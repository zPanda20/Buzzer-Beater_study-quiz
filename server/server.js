// Buzzer Beater game server: Express for two small JSON endpoints, Socket.IO for the live game.
// The game screens are static files on GitHub Pages; this server only carries game messages.

import express from 'express';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { Server } from 'socket.io';
import { Room, prepareBank, catalog, normalizeSettings, newPin } from './game.js';

const PORT = Number(process.env.PORT) || 3001;
const ALLOWED = (process.env.ALLOWED_ORIGINS || 'https://zpanda20.github.io,http://localhost:5173,http://localhost:4173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const allowAll = ALLOWED.includes('*');
const originOk = (origin) => !origin || allowAll || ALLOWED.includes(origin);

const bank = prepareBank(JSON.parse(readFileSync(new URL('./bank.json', import.meta.url), 'utf8')));
const catalogJson = catalog(bank);
console.log(`Loaded ${bank.questions.length} questions (bank built ${bank.generatedAt})`);

const rooms = new Map(); // pin -> Room

// ---------------------------------------------------------------- http
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && originOk(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
  }
  next();
});
app.get('/', (_req, res) => res.type('text').send('Buzzer Beater game server is running.'));
app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size, questions: bank.questions.length }));
app.get('/api/catalog', (_req, res) => res.json(catalogJson));

const http = createServer(app);
const io = new Server(http, {
  cors: { origin: (origin, cb) => cb(null, originOk(origin)) },
  pingInterval: 20000,
  pingTimeout: 25000,
});

// ---------------------------------------------------------------- broadcasting
// Many changes can happen in one tick (e.g. the last answer ends the question). Send once per tick.
const pending = new Set();
function broadcast(room) {
  if (pending.has(room)) return;
  pending.add(room);
  setImmediate(() => {
    pending.delete(room);
    if (!rooms.has(room.pin)) return;
    if (room.hostSocketId) io.to(room.hostSocketId).emit('state', room.hostView());
    for (const p of room.players.values()) {
      if (p.connected && p.socketId) io.to(p.socketId).emit('state', room.playerView(p));
    }
  });
}

function createRoom(settings) {
  const pin = newPin(new Set(rooms.keys()));
  const room = new Room({ pin, bank, settings, onChange: () => broadcast(room) });
  rooms.set(pin, room);
  return room;
}

function closeRoom(room, reason) {
  room.destroy();
  rooms.delete(room.pin);
  for (const p of room.players.values()) if (p.socketId) io.to(p.socketId).emit('closed', { reason });
  if (room.hostSocketId) io.to(room.hostSocketId).emit('closed', { reason });
}

// ---------------------------------------------------------------- sockets
const ack = (fn) => (typeof fn === 'function' ? fn : () => {});
const findRoom = (pin) => rooms.get(String(pin ?? '').replace(/\D/g, ''));

io.on('connection', (socket) => {
  const hostRoom = () => {
    const room = rooms.get(socket.data.pin);
    return room && socket.data.role === 'host' && room.hostSocketId === socket.id ? room : null;
  };
  const playerCtx = () => {
    const room = rooms.get(socket.data.pin);
    const player = room?.players.get(socket.data.playerId);
    return room && player && socket.data.role === 'player' ? { room, player } : null;
  };

  socket.on('host:create', (raw, done) => {
    done = ack(done);
    const settings = normalizeSettings(raw, bank);
    if (settings.topics.length === 0) return done({ error: 'Pick at least one topic.' });
    const room = createRoom(settings);
    if (room.questions.length === 0) {
      closeRoom(room, 'empty');
      return done({ error: 'No questions match those topics.' });
    }
    room.hostSocketId = socket.id;
    socket.data = { pin: room.pin, role: 'host' };
    done({ pin: room.pin, hostToken: room.hostToken });
    broadcast(room);
  });

  socket.on('host:resume', ({ pin, hostToken } = {}, done) => {
    done = ack(done);
    const room = findRoom(pin);
    if (!room || room.hostToken !== hostToken) return done({ error: 'gone' });
    room.hostSocketId = socket.id;
    socket.data = { pin: room.pin, role: 'host' };
    room.touch();
    done({ pin: room.pin });
    broadcast(room);
  });

  socket.on('host:action', ({ type, playerId, at } = {}, done) => {
    done = ack(done);
    const room = hostRoom();
    if (!room) return done({ error: 'Not the host of a live game.' });
    // "Next" says which screen it was pressed on, so a double click (or a laggy second click)
    // cannot skip the reading time or a whole question.
    if (type === 'next' && at !== `${room.phase}:${room.index}`) return done({ ok: false, stale: true });
    switch (type) {
      case 'start':
        if (room.players.size === 0) return done({ error: 'Wait for at least one player to join.' });
        room.start();
        break;
      case 'next':
        room.next();
        break;
      case 'end':
        room.finish();
        break;
      case 'lock':
        room.setLocked(true);
        break;
      case 'unlock':
        room.setLocked(false);
        break;
      case 'kick': {
        const p = room.kick(playerId);
        if (p?.socketId) {
          io.to(p.socketId).emit('kicked');
          io.sockets.sockets.get(p.socketId)?.disconnect(true);
        }
        break;
      }
      case 'close':
        closeRoom(room, 'host');
        break;
      default:
        return done({ error: 'Unknown action' });
    }
    done({ ok: true });
  });

  socket.on('player:check', ({ pin } = {}, done) => {
    done = ack(done);
    const room = findRoom(pin);
    if (!room) return done({ error: 'No game with that PIN. Check the number on the big screen.' });
    if (room.phase === 'podium') return done({ error: 'This game has finished.' });
    if (room.locked) return done({ error: 'This game is locked. Ask the host to unlock it.' });
    done({ ok: true, pin: room.pin, started: room.phase !== 'lobby' });
  });

  socket.on('player:join', ({ pin, name } = {}, done) => {
    done = ack(done);
    const room = findRoom(pin);
    if (!room) return done({ error: 'No game with that PIN. Check the number on the big screen.' });
    const res = room.join(name, socket.id);
    if (res.error) return done({ error: res.error });
    socket.data = { pin: room.pin, role: 'player', playerId: res.player.id };
    done({ pin: room.pin, playerId: res.player.id, token: res.player.token, name: res.player.name });
  });

  socket.on('player:resume', ({ pin, token } = {}, done) => {
    done = ack(done);
    const room = findRoom(pin);
    if (!room) return done({ error: 'gone' });
    const res = room.resume(token, socket.id);
    if (res.error) return done({ error: res.error });
    socket.data = { pin: room.pin, role: 'player', playerId: res.player.id };
    done({ pin: room.pin, playerId: res.player.id, name: res.player.name });
  });

  socket.on('player:answer', ({ choice } = {}, done) => {
    done = ack(done);
    const ctx = playerCtx();
    if (!ctx) return done({ error: 'Not in a game.' });
    done({ ok: ctx.room.answer(ctx.player.id, choice) });
  });

  socket.on('player:leave', () => {
    const ctx = playerCtx();
    if (ctx) ctx.room.kick(ctx.player.id);
    socket.data = {};
  });

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data?.pin);
    if (room) room.disconnect(socket.id);
  });
});

// ---------------------------------------------------------------- cleanup
// Rooms live in memory. Drop finished games after an hour and any game idle for three hours.
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    const idle = now - room.lastActivity;
    if ((room.phase === 'podium' && idle > 60 * 60 * 1000) || idle > 3 * 60 * 60 * 1000) closeRoom(room, 'expired');
  }
}, 5 * 60 * 1000).unref();

http.listen(PORT, () => console.log(`Buzzer Beater server listening on :${PORT}`));
