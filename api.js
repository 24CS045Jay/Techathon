const express = require('express');
const Behavior = require('../models/Behavior');
const jwt = require('jsonwebtoken');
const { verifyToken } = require('../auth');

module.exports = function(io) {
  const router = express.Router();

  router.post('/prediction', async (req, res) => {
    try {
      const { timestamp, behaviorType, engagementScore, cameraId, sessionId } = req.body;
      const b = new Behavior({ timestamp, behaviorType, engagementScore, cameraId, sessionId });
      await b.save();
      const payload = { timestamp: b.timestamp, behaviorType: b.behaviorType, engagementScore: b.engagementScore, cameraId: b.cameraId, sessionId: b.sessionId };
      if (io) io.emit('prediction', payload);
      return res.json({ ok: true });
    } catch (err) {
      console.error(err); return res.status(500).json({ error: 'save_failed' });
    }
  });

  router.get('/data', async (req, res) => {
    const rows = await Behavior.find({}).sort({ timestamp: -1 }).limit(200).lean();
    res.json(rows.reverse());
  });

  router.post('/auth/login', (req, res) => {
    const { username, password } = req.body;
    const ADMIN_USER = process.env.ADMIN_USER || 'admin';
    const ADMIN_PASS = process.env.ADMIN_PASS || 'password';
    if (username === ADMIN_USER && password === ADMIN_PASS) {
      const token = jwt.sign({ user: username }, process.env.JWT_SECRET || 'secret', { expiresIn: '12h' });
      return res.json({ token });
    }
    return res.status(401).json({ error: 'invalid_credentials' });
  });

  router.get('/export', verifyToken, async (req, res) => {
    const rows = await Behavior.find({}).sort({ timestamp: -1 }).lean();
    const header = ['timestamp','behaviorType','engagementScore','cameraId','sessionId'];
    const lines = [header.join(',')];
    rows.forEach(r => {
      lines.push([new Date(r.timestamp).toISOString(), r.behaviorType, r.engagementScore, r.cameraId||'', r.sessionId||'' ].join(','));
    });
    const csv = lines.join('\n');
    res.setHeader('Content-Type','text/csv');
    res.setHeader('Content-Disposition','attachment; filename="behavior_report.csv"');
    res.send(csv);
  });

  return router;
}
