import { createServer } from 'node:http';
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile, stat, mkdir, rename, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { extname, resolve, sep } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { inputFrom, newPlayer, tickPlayer, usePlace, VOICE_RANGE } from '../src/simulation.js';

const maxPlayers = 24;
const boot = Date.now() - 61000;
const derive = promisify(scrypt);
const attempts = new Map();
const pending = new Set();
const namePattern = /^[a-zA-Z0-9_.-]{3,20}$/;
function clientIP(request) {
  const address = request.socket.remoteAddress;
  if (process.env.CITY_TRUST_LOCAL_PROXY !== '1' ||
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)) return address;
  const forwarded = request.headers['x-forwarded-for']?.split(',').at(-1)?.trim();
  return forwarded && isIP(forwarded) ? forwarded : address;
}
const root = resolve('dist');
const savePath = resolve(process.env.CITY_DATA_DIR || 'data', 'players.json');
const records = new Map();
try {
  const loaded = JSON.parse(await readFile(savePath, 'utf8'));
  for (const [key, value] of Object.entries(loaded)) records.set(key, value);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const clients = new Map();
const activeKeys = new Set();
const idle = inputFrom(null);
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml'
};
const iceServers = process.env.CITY_ICE_SERVERS ? JSON.parse(process.env.CITY_ICE_SERVERS) : undefined;

const server = createServer(async (req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ players: clients.size, capacity: maxPlayers }));
    return;
  }
  try {
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405).end();
      return;
    }
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw new Error('not found');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff', 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
server.on('upgrade', (request, socket, head) => {
  if (request.url !== '/city' || sockets.clients.size >= maxPlayers + 6) {
    socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
    return;
  }
  sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request));
});

function send(socket, value) {
  if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 65536) {
    socket.send(JSON.stringify(value));
  }
}

function publicPlayer({ id, player, voice }) {
  const { name, x, z, a, pace, vehicle } = player;
  return { id, name, x, z, a, pace, vehicle, voice };
}

let dirty = false;
let writing = null;
async function flush() {
  if (writing || !dirty) return writing;
  dirty = false;
  writing = (async () => {
    await mkdir(resolve(savePath, '..'), { recursive: true });
    await writeFile(savePath + '.tmp', JSON.stringify(Object.fromEntries(records)), { mode: 0o600 });
    await rename(savePath + '.tmp', savePath);
  })();
  try {
    await writing;
  } catch (error) {
    dirty = true;
    console.error('Saving players failed', error.message);
  } finally {
    writing = null;
  }
}

function remember(client) {
  const { money, bag, jobs, teaOwner } = client.player;
  const next = JSON.stringify({ money, bag, jobs, teaOwner });
  if (next === client.lastProgress) return;
  client.lastProgress = next;
  const existing = records.get(client.key);
  records.set(client.key, { ...existing, progress: JSON.parse(next) });
  dirty = true;
}

async function authorize(msg, ip) {
  if (typeof msg.name !== 'string' || !namePattern.test(msg.name) ||
      typeof msg.password !== 'string' || msg.password.length < 8 || msg.password.length > 100 ||
      !['register', 'login'].includes(msg.mode)) throw new Error('Kiểm tra tên và mật khẩu (ít nhất 8 ký tự).');
  const now = Date.now();
  const attempt = attempts.get(ip);
  if (attempt && now - attempt.start < 60000) {
    if (attempt.count >= 15) throw new Error('Thử lại sau một phút.');
    attempt.count++;
  } else {
    attempts.set(ip, { count: 1, start: now });
  }
  const key = msg.name.toLowerCase();
  if (pending.has(key) || pending.size >= 4) throw new Error('Máy chủ đang xử lý đăng nhập. Hãy thử lại.');
  pending.add(key);
  try {
    const existing = records.get(key);
    if (msg.mode === 'register' && existing) throw new Error('Tên tài khoản đã được sử dụng.');
    if (msg.mode === 'register' && records.size >= 10000) throw new Error('Máy chủ đã đạt giới hạn tài khoản.');
    const salt = existing?.salt || randomBytes(16).toString('hex');
    const secret = await derive(msg.password, salt, 64);
    if (msg.mode === 'login') {
      if (!existing || !timingSafeEqual(Buffer.from(existing.hash, 'hex'), secret)) throw new Error('Tên tài khoản hoặc mật khẩu chưa đúng.');
      return { key, name: existing.name, progress: existing.progress, firstVisit: false };
    }
    records.set(key, { name: msg.name, salt, hash: secret.toString('hex'), progress: {} });
    dirty = true;
    return { key, name: msg.name, firstVisit: true };
  } finally {
    pending.delete(key);
  }
}

sockets.on('connection', (socket, request) => {
  let client;
  let joining = false;
  let budget = 75;
  socket.isAlive = true;
  const joinTimeout = setTimeout(() => {
    if (!client) socket.close(1008, 'Join required');
  }, 8000);
  const replenish = setInterval(() => { budget = 75; }, 1000);
  socket.on('pong', () => { socket.isAlive = true; });
  socket.on('error', () => socket.terminate());
  socket.on('close', () => {
    clearTimeout(joinTimeout);
    clearInterval(replenish);
    if (!client) return;
    activeKeys.delete(client.key);
    remember(client);
    clients.delete(client.id);
  });
  socket.on('message', async (raw, binary) => {
    if (binary || --budget < 0) return;
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    const now = Date.now();
    if (!client) {
      if (msg.type !== 'join' || joining) return;
      joining = true;
      try {
        const account = await authorize(msg, clientIP(request));
        if (socket.readyState !== WebSocket.OPEN) return;
        if (activeKeys.has(account.key)) throw new Error('Hồ sơ đang chơi trên một kết nối khác.');
        if (clients.size >= maxPlayers) throw new Error('Phòng đã đầy.');
        client = { id: randomUUID(), key: account.key, player: newPlayer(account.name, account.progress),
          socket, input: idle, lastInput: 0, voice: false };
        clients.set(client.id, client);
        activeKeys.add(account.key);
        clearTimeout(joinTimeout);
        remember(client);
        send(socket, { type: 'welcome', id: client.id, player: client.player, now, worldTime: now - boot,
          firstVisit: account.firstVisit, iceServers });
      } catch (error) {
        send(socket, { type: 'error', message: error.message });
        socket.close(1008);
      }
      return;
    }
    if (msg.type === 'input') {
      client.input = inputFrom(msg);
      client.lastInput = now;
    } else if (msg.type === 'use') {
      if (typeof msg.action === 'string') usePlace(client.player, now, msg.action);
      remember(client);
    } else if (msg.type === 'voice') {
      client.voice = msg.enabled === true;
    } else if (msg.type === 'signal' && client.voice) {
      const target = clients.get(msg.to);
      if (!target?.voice || target === client || !msg.data || typeof msg.data !== 'object') return;
      if (Math.hypot(client.player.x - target.player.x, client.player.z - target.player.z) > VOICE_RANGE + 2) return;
      send(target.socket, { type: 'signal', from: client.id, data: msg.data });
    }
  });
});

let last = performance.now();
let frame = 0;
const tick = setInterval(() => {
  const time = performance.now();
  const dt = Math.min(0.1, (time - last) / 1000);
  last = time;
  const now = Date.now();
  for (const client of clients.values()) {
    tickPlayer(client.player, now - client.lastInput < 420 ? client.input : idle, dt, now);
    remember(client);
  }
  if (++frame % 2 !== 0 || !clients.size) return;
  const others = [...clients.values()].map(publicPlayer);
  for (const client of clients.values()) {
    const { x, z } = client.player;
    send(client.socket, {
      type: 'state', now, worldTime: now - boot, self: client.player, count: clients.size,
      players: others.filter((other) => other.id !== client.id && Math.hypot(other.x - x, other.z - z) < 58)
    });
  }
}, 50);

const heartbeat = setInterval(() => {
  for (const [ip, attempt] of attempts) if (Date.now() - attempt.start > 60000) attempts.delete(ip);
  for (const ws of sockets.clients) {
    if (!ws.isAlive) ws.terminate();
    else {
      ws.isAlive = false;
      ws.ping();
    }
  }
}, 10000);
const autosave = setInterval(() => void flush(), 5000);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    clearInterval(heartbeat);
    clearInterval(autosave);
    clearInterval(tick);
    if (writing) await writing.catch(() => {});
    await flush();
    for (const ws of sockets.clients) ws.terminate();
    server.close();
  });
}
server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log('Cozy City listening on port', server.address().port);
});
