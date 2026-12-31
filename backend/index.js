const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const axios = require('axios');
const FormData = require('form-data');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
  }
});

app.get('/', (req, res) => {
  res.send('Voice Clone Detector Backend is running');
});

// Order matters: higher index = higher severity
const RISK_ORDER = ['LOW', 'VERIFY', 'HIGH', 'CRITICAL'];

function smoothRisk(history) {
  // history: array of recent risk_level strings, most recent last
  if (history.length === 0) return null;

  const recent = history.slice(-3); // look at last 3 windows

  // Count occurrences of each level in the recent window
  const counts = {};
  recent.forEach((lvl) => {
    counts[lvl] = (counts[lvl] || 0) + 1;
  });

  // Find the level with the most occurrences (majority vote).
  // Ties broken by picking the higher-severity level (safer default).
  let bestLevel = recent[recent.length - 1];
  let bestCount = 0;
  for (const lvl of recent) {
    const c = counts[lvl];
    if (
      c > bestCount ||
      (c === bestCount && RISK_ORDER.indexOf(lvl) > RISK_ORDER.indexOf(bestLevel))
    ) {
      bestCount = c;
      bestLevel = lvl;
    }
  }

  return {
    smoothedLevel: bestLevel,
    agreement: bestCount,
    windowSize: recent.length
  };
}

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  // Per-connection rolling history of raw risk levels
  const riskHistory = [];

  socket.on('audio_chunk', async (data) => {
    console.log('Received audio chunk from', socket.id, '- size:', data.length || data.byteLength);

    try {
      const formData = new FormData();
      formData.append('file', Buffer.from(data), {
        filename: 'chunk.webm',
        contentType: 'audio/webm',
      });

      const response = await axios.post('http' + '://' + 'localhost:8000/analyze', formData, {
        headers: formData.getHeaders(),
      });

      if (response.data && response.data.status === 'success') {
        const rawLevel = response.data.result.risk.risk_level;
        riskHistory.push(rawLevel);
        if (riskHistory.length > 10) riskHistory.shift(); // cap memory

        const smoothing = smoothRisk(riskHistory);

        // Attach smoothing info alongside the raw result, without
        // altering the original per-window scores.
        response.data.smoothed_risk_level = smoothing.smoothedLevel;
        response.data.smoothing_agreement = `${smoothing.agreement}/${smoothing.windowSize}`;
      }

      const result = (response.data && response.data.result) || response.data || {};
      const rawRisk = (result.risk && (result.risk.risk_level || result.risk.level)) || 'verify';
      const titleCase = rawRisk.charAt(0).toUpperCase() + rawRisk.slice(1).toLowerCase();
      const pSpoof =
        (result.aasist && result.aasist.spoof_probability) !== undefined
          ? result.aasist.spoof_probability
          : (result.p_aasist_spoof !== undefined ? result.p_aasist_spoof : 0);
      const score =
        (result.fusion && result.fusion.combined_spoof_score) !== undefined
          ? result.fusion.combined_spoof_score
          : pSpoof;

      const detections = {
        aasist:
          result.aasist && result.aasist.spoof_probability !== undefined
            ? result.aasist.spoof_probability
            : pSpoof,
        ssl:
          result.ssl && result.ssl.fake_probability !== undefined
            ? result.ssl.fake_probability
            : 0,
        replay:
          result.replay && result.replay.replay_probability !== undefined
            ? result.replay.replay_probability
            : 0,
      };

      socket.emit('verdict', {
        risk: titleCase,
        p_aasist_spoof: pSpoof,
        score: score,
        action: (result.risk && result.risk.action) || '',
        detections: detections,
      });
    } catch (err) {
      console.error('Error calling AASIST API:', err.message);
      socket.emit('verdict', { error: 'Analysis failed' });
    }
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
