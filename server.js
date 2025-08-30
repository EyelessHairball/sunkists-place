const http = require('http');
const express = require('express');
const socketio = require('socket.io');
const fs = require('fs');

const DATA_FILE = 'data.json';
const USERS_FILE = 'users.json';

function loadUsers() {
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function saveUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users));
}

function loadData() {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return { pixels: data.pixels || {}, notes: data.notes || {} };
  } catch {
    return { pixels: {}, notes: {} };
  }
}

function saveData(pixels, notes) {
  fs.writeFileSync(DATA_FILE, JSON.stringify({ pixels, notes }));
}

const app = express();
const server = http.createServer(app);
const io = socketio(server);

let { pixels, notes } = loadData();

io.on('connection', (socket) => {
  socket.emit('init', { pixels, notes });

    socket.on('draw_pixel', ({ x, y, color }) => {
    pixels[`${x},${y}`] = color;
    saveData(pixels, notes);
    io.emit('draw_pixel', { x, y, color });
    });

    socket.on('erase_pixel', ({ x, y }) => {
    delete pixels[`${x},${y}`];
    saveData(pixels, notes);
    io.emit('erase_pixel', { x, y });
    });

    socket.on('add_note', ({ x, y, message }) => {
    notes[`${x},${y}`] = { message };
    saveData(pixels, notes);
    io.emit('add_note', { x, y, message });
    });

    socket.on('remove_note', ({ x, y }) => {
    delete notes[`${x},${y}`];
    saveData(pixels, notes);
    io.emit('remove_note', { x, y });
    });
});


app.use(express.json());

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Missing username or password' });
    let users = loadUsers();
    if (users[username] && users[username] === password) {
        res.json({ success: true, registered: false });
    } else if (!users[username]) {
        users[username] = password;
        saveUsers(users);
        res.json({ success: true, registered: true });
    } else {
        res.status(401).json({ error: 'Invalid username or password' });
    }
});


app.use(express.static('.'));

server.listen(3000, () => console.log('Server running on http://localhost:3000'));