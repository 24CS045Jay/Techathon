require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

const PORT = process.env.PORT || 8080;

async function start() {
  const mongo = process.env.MONGO_URI || 'mongodb://localhost:27017/behaviordb';
  try {
    await mongoose.connect(mongo, { useNewUrlParser: true, useUnifiedTopology: true });
    console.log('MongoDB connected');
  } catch (err) { console.warn('MongoDB connect failed', err); }

  const server = http.createServer(app);
  const { Server } = require('socket.io');
  const io = new Server(server, { cors: { origin: '*' } });
  io.on('connection', (sock) => console.log('client connected', sock.id));

  const apiRouter = require('./routes/api')(io);
  app.use('/api', apiRouter);

  // serve frontend files from parent folder
  app.use('/', express.static(path.join(__dirname, '..')));

  server.listen(PORT, () => console.log('Server listening on', PORT));
}

start();
