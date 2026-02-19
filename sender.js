const fetch = require('node-fetch');

const BACKEND = process.env.BACKEND_URL || 'http://localhost:8080/api/prediction';
const behaviors = ['reading','writing','discussion','sleeping'];

function randInt(a,b){ return Math.floor(Math.random()*(b-a+1))+a }

async function send() {
  const payload = {
    timestamp: new Date().toISOString(),
    behaviorType: behaviors[randInt(0,behaviors.length-1)],
    engagementScore: randInt(20,100),
    cameraId: 'cam-1',
    sessionId: 'session-' + randInt(1,3)
  };
  try {
    await fetch(BACKEND, { method: 'POST', body: JSON.stringify(payload), headers: {'Content-Type':'application/json'} });
    console.log('sent', payload);
  } catch (err) { console.warn('send failed', err.message); }
}

setInterval(send, 3000);
console.log('ML simulator running, posting to', BACKEND);
