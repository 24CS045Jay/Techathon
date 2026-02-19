const mongoose = require('mongoose');

const BehaviorSchema = new mongoose.Schema({
  timestamp: { type: Date, default: Date.now },
  behaviorType: { type: String, required: true },
  engagementScore: { type: Number, default: 0 },
  cameraId: { type: String },
  sessionId: { type: String }
});

module.exports = mongoose.model('Behavior', BehaviorSchema);
