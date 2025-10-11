const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const WebSocket = require('ws');
const os = require('os');

require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT;

// HTTP endpoint to verify token
app.get('/verify-token', (req, res) => {
  const token = req.query.token;
  if (!token) return res.status(400).json({ valid: false, error: 'no token' });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    return res.json({ valid: true, user: decoded });
  } catch (err) {
    return res.status(401).json({ valid: false, error: 'Invalid or expired token' });
  }
});

app.get('/create-connection', (req, res) => {
    const user = { token: req.query.token, username: req.query.user }
    if (req.query.token == process.env.TOKEN) {
        const data = jwt.sign(user, process.env.JWT_SECRET, {expiresIn: '1h'})
        return res.json({ valid: true, user: data})
    }
    return res.status(401).json({ valid: false, error: "invalid secret"})
})

// Create HTTP server for both Express and WebSocket
const server = app.listen(PORT, () => {
  console.log(`HTTP & WS server running on http://localhost:${PORT}`);
});

//map of users/"rooms"
const userGroups = new Map()

// function to send groupsize to group
function groupSize(user) {
    const group = userGroups.get(user)
    if (!group) return
    const message = JSON.stringify({
        type: 'groupSize',
        size: group.size
    })
    for (const ws of group) {
        if (ws.readyState === ws.OPEN) {
            ws.send(message);
        }
    }
}

// Attach WebSocket server to port
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws, req) => {
  
  // Extract token and decode from query
  const urlParams = new URLSearchParams(req.url.slice(1));
  const token = urlParams.get('token');

  let decoded
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    console.log('Invalid token:', token);
    ws.send(JSON.stringify({ status: 1, msg: 'ERROR: Invalid token.' }));
    return ws.close();
  }
  // username for group
  const user = decoded.username
  
  if (!userGroups.has(user)) {
    userGroups.set(user, new Set())
  }
  userGroups.get(user).add(ws)
  console.log(user +" connected")

  groupSize(user); //update client on connected users

  ws.on('message', (message) => {
    console.log('Received message:', message.toString());

    //Makes sure messages are sent only to same user
    const group = userGroups.get(user)
    for (const client of group) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({
            type: 'message',
            status: 0,
            msg: String(message)
            }));
        }
    }
    
  });

    ws.on('close', () => {
        console.log(user + ' disconnected')
        const group = userGroups.get(user)
        if (group) {
            group.delete(ws)
            groupSize(user)
            if (group.size === 0) {
                userGroups.delete(user)
            }
        }
    });
});
