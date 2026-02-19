#!/usr/bin/env python3
"""
Smart Classroom Monitor - Flask backend for Jetson Nano

- Streams MJPEG video from a webcam after running YOLOv8 inference
- Provides a /stats endpoint with current label/confidence and engagement counts

Requirements:
- Place `best.pt` in the same folder as this file or in ../model/best.pt
"""
import atexit
import logging
import os
import threading
import time
from typing import Optional

import cv2
import numpy as np
import torch
from flask import Flask, Response, jsonify, render_template

try:
    # Try to import ultralytics YOLO API first
    from ultralytics import YOLO
except Exception:
    YOLO = None

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("smart-classroom")

# Config
MODEL_FILENAMES = [
    "best.pt",
    os.path.join("..", "model", "best.pt"),
]
WEBCAM_SRC = 0
WEBCAM_WIDTH = 640
WEBCAM_HEIGHT = 480
USE_HALF_ON_CUDA = True

# Engagement sets
ENGAGED = {"Looking_Forward", "Raising_Hand", "Reading", "Writting"}
NOT_ENGAGED = {"Sleeping", "Turning_Around", "Standing"}

# Globals to hold stats
current_label = "Unknown"
current_confidence = 0.0
engaged_count = 0
not_engaged_count = 0
stats_lock = threading.Lock()


def find_model_path() -> Optional[str]:
    """Return the first existing model path or None."""
    for path in MODEL_FILENAMES:
        if os.path.isabs(path):
            check = path
        else:
            check = os.path.join(os.path.dirname(__file__), path)
        if os.path.exists(check):
            return check
    return None


class CameraStreamer:
    """Threaded camera reader to avoid blocking inference and streaming."""

    def __init__(self, src=WEBCAM_SRC):
        self.src = src
        self.cap = cv2.VideoCapture(self.src)
        # Set preferred resolution
        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, WEBCAM_WIDTH)
        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, WEBCAM_HEIGHT)

        self.lock = threading.Lock()
        self.frame = None
        self.running = True
        self.thread = threading.Thread(target=self._reader, daemon=True)
        self.thread.start()

    def _reader(self):
        while self.running:
            try:
                ret, frame = self.cap.read()
                if not ret:
                    # brief pause on failure
                    time.sleep(0.1)
                    continue
                with self.lock:
                    self.frame = frame
            except Exception:
                time.sleep(0.1)

    def read(self):
        with self.lock:
            if self.frame is None:
                return None
            return self.frame.copy()

    def stop(self):
        self.running = False
        try:
            self.thread.join(timeout=1.0)
        except Exception:
            pass
        try:
            self.cap.release()
        except Exception:
            pass


def load_model(model_path: str):
    """Load the YOLOv8 model using ultralytics if available, or try torch fallback."""
    if YOLO is not None:
        try:
            model = YOLO(model_path)
            logger.info("Loaded model with ultralytics: %s", model_path)
            return model
        except Exception as e:
            logger.exception("ultralytics YOLO load failed: %s", e)

    # Fallback: try torch.load (best-effort). This provides a minimal wrapper
    try:
        checkpoint = torch.load(model_path, map_location="cpu")
        logger.info("Loaded model checkpoint via torch.load (fallback)")
        return checkpoint
    except Exception as e:
        logger.exception("Failed to load model: %s", e)
        return None


def parse_results(model, result):
    """Parse an ultralytics Results object (best-effort) to get label and confidence."""
    label = "Unknown"
    confidence = 0.0

    try:
        # ultralytics Results has .probs for classification models
        if hasattr(result, "probs") and result.probs is not None:
            probs = result.probs.cpu().numpy().flatten()
            if probs.size > 0:
                idx = int(np.argmax(probs))
                confidence = float(probs[idx]) * 100.0
                try:
                    label = model.names[idx]
                except Exception:
                    label = str(idx)
                return label, confidence

        # Detection model fallback: use boxes
        if hasattr(result, "boxes") and len(result.boxes) > 0:
            box = result.boxes[0]
            cls = int(box.cls[0]) if hasattr(box, "cls") else 0
            confidence = float(box.conf[0]) * 100.0 if hasattr(box, "conf") else 0.0
            try:
                label = model.names[cls]
            except Exception:
                label = str(cls)
            return label, confidence
    except Exception:
        logger.exception("Error parsing results")

    return label, confidence


def create_app():
    app = Flask(__name__, template_folder="templates", static_folder="static")

    model_path = find_model_path()
    model = None
    device = "cpu"
    use_half = False

    if model_path:
        # choose device
        if torch.cuda.is_available():
            device = "cuda:0"
            use_half = USE_HALF_ON_CUDA
        else:
            device = "cpu"

        logger.info("Attempting to load model from %s on device %s", model_path, device)
        model = load_model(model_path)
        if model is None:
            logger.error("Model load failed. The server will still run but without inference.")
    else:
        logger.error("No model file found. Looked for: %s", MODEL_FILENAMES)

    # Start camera
    camera = CameraStreamer(WEBCAM_SRC)

    @app.route("/")
    def index():
        return render_template("index.html")

    def generate_frames():
        """Generator that yields MJPEG frames after performing inference and overlay.

        Uses a global model and camera. Keeps counts updated under lock.
        """
        global current_label, current_confidence, engaged_count, not_engaged_count

        boundary = b"--frame\r\n"
        headers = b"Content-Type: image/jpeg\r\nContent-Length: "

        while True:
            frame = camera.read()
            if frame is None:
                # produce a blank frame
                blank = np.zeros((WEBCAM_HEIGHT, WEBCAM_WIDTH, 3), dtype=np.uint8)
                ret, jpg = cv2.imencode(".jpg", blank)
                data = jpg.tobytes()
                yield boundary + b"Content-Type: image/jpeg\r\n\r\n" + data + b"\r\n"
                time.sleep(0.1)
                continue

            label = "Unknown"
            conf = 0.0

            if model is not None and YOLO is not None:
                try:
                    # ultralytics accepts numpy arrays (RGB) or BGR; use RGB for classification
                    img = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    # Call model once per frame; pass device and half for Jetson optimization
                    results = model(img, device=device, half=use_half, imgsz=640)
                    r = results[0]
                    label, conf = parse_results(model, r)
                except Exception:
                    logger.exception("Inference failed for a frame")

            # Update global stats safely
            with stats_lock:
                current_label = label
                current_confidence = conf
                if label in ENGAGED:
                    engaged_count += 1
                elif label in NOT_ENGAGED:
                    not_engaged_count += 1

            # Overlay text on frame
            overlay_text = f"{label} {conf:.1f}%"
            cv2.putText(
                frame,
                overlay_text,
                (10, 30),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.9,
                (0, 255, 0),
                2,
                cv2.LINE_AA,
            )

            # Encode as JPEG
            ret, jpg = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
            if not ret:
                logger.warning("Failed to encode frame to JPEG")
                time.sleep(0.01)
                continue

            data = jpg.tobytes()
            yield boundary + b"Content-Type: image/jpeg\r\n\r\n" + data + b"\r\n"
            # small sleep to reduce CPU usage; adjust for desired FPS
            time.sleep(0.02)

    @app.route("/video_feed")
    def video_feed():
        return Response(generate_frames(), mimetype="multipart/x-mixed-replace; boundary=frame")

    @app.route("/stats")
    def stats():
        with stats_lock:
            return jsonify(
                {
                    "current_label": current_label,
                    "confidence": round(current_confidence, 2),
                    "engaged_count": engaged_count,
                    "not_engaged_count": not_engaged_count,
                }
            )

    def shutdown_hook():
        logger.info("Shutting down camera and cleaning up...")
        try:
            camera.stop()
        except Exception:
            pass

    atexit.register(shutdown_hook)

    return app


if __name__ == "__main__":
    app = create_app()
    # Run Flask on all interfaces
    app.run(host="0.0.0.0", port=5000, threaded=True)
