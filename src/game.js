import { illuminate } from './lighting.js';
import * as T from 'three';
import './game.css';
import { makeCity, makeActor, animateActor, discardActor, board } from './city-world.js';
import {
  DAY_SECONDS, WATER, clamp, height, inputFrom, movePlayer, nearby, newPlayer, npcPosition,
  places, placeMenu, shopkeepers, tickPlayer, usePlace
} from './simulation.js';
import { createVoice } from './voice.js';

const el = (id) => document.getElementById(id);
const canvas = el('game');
let renderer;
try {
  renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch {
  el('feedback').textContent = 'Thiết bị cần WebGL 2 để chơi Cozy City.';
}
if (renderer) launch();

function launch() {
  const mobile = matchMedia('(pointer: coarse)').matches;
  const root = new T.Scene();
  const sky = new T.Color();
  root.background = sky;
  root.fog = new T.Fog('#b8d9d6', 39, 131);
  const camera = new T.PerspectiveCamera(56, 1, 0.1, 175);
  const sunlight = new T.DirectionalLight('#ffdeb1', 2);
  const ambient = new T.HemisphereLight('#dcf4ff', '#b89980', 1.5);
  sunlight.position.set(-18, 33, 10);
  root.add(sunlight, ambient);
  {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
    Object.assign(sunlight.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, far: 112 });
    sunlight.shadow.normalBias = .048;
    sunlight.shadow.intensity = .89;
  }
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .91;
  const city = makeCity(root);
  const lightFrame = illuminate(root, renderer, sunlight);
  const local = makeActor(root, '#bc6254', '#e6ab87');
  const clothes = ['#799d88', '#6d80a7', '#c28762', '#937b9e', '#c86f73', '#6899a2'];
  const skins = ['#d6a079', '#a46752', '#edb799', '#bf8269'];
  const walkers = Array.from({ length: 6 }, (_, i) => makeActor(root, clothes[i], skins[i % skins.length], undefined, i));
  const customerLines = ['Cho mình một ly!', 'Một trà sữa nhé!', 'Món gì ngon vậy?', 'Chào bác sĩ!', 'Có người báo mất đồ!', 'Hôm nay biển êm.'];
  const customerBubbles = walkers.map((walker, i) => {
    const bubble = board(customerLines[i], '#e9c58a', 3.15);
    bubble.position.y = 2.3;
    bubble.visible = false;
    walker.root.add(bubble);
    return bubble;
  });
  const managers = places.filter((place) => shopkeepers[place.id]).map((place, i) => {
    const actor = makeActor(root, clothes[i % 6], skins[(i + 1) % 4], undefined, i);
    const state = { x: place.x - 0.85, z: place.z - 0.85, a: 0.6, pace: 0 };
    animateActor(actor, state, 0, 0, true);
    return { actor, state };
  });
  const online = el('online');
  const merchant = el('merchant');
  const bag = el('bag');
  const keys = new Set();
  const remotes = new Map();
  const saveKey = 'cozy-solo-v2';
  const read = (key, fallback = '') => {
    try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
  };
  const save = (key, value) => {
    try { localStorage.setItem(key, value); } catch { /* private mode */ }
  };
  let soloSave = {};
  try { soloSave = JSON.parse(read(saveKey, '{}')); } catch { /* corrupted save */ }
  let solo = newPlayer('Cư dân', soloSave);
  let player = solo;
  let authoritative;
  let socket;
  let self;
  let connecting = false;
  let remoteCount = 0;
  let offset = 0;
  let guide = '';
  let toastUntil = 0;
  let lastNotice = 0;
  let soloClock = 61000;
  let serverClock = 0;
  let yaw = 0.47;
  let pitch = 0.16;
  let zoom = 6.3;
  let joyX = 0, joyZ = 0, sprint = false;
  let drag;
  let merchantId = '';
  let merchantSignature = '';
  let ratio = Math.min(devicePixelRatio, mobile ? 1.25 : 1.65);
  let slowFrames = 0;
  let lastFrame = performance.now();
  let lastInput = 0, lastHUD = 0, lastSave = 0, lastEnvironment = 0;
  const initialEndpoint = location.hostname === 'appassets.androidplatform.net'
    ? (import.meta.env.VITE_CITY_SERVER || '') : location.origin;
  el('endpoint').value = read('cozy-endpoint-v2', initialEndpoint);
  el('nickname').value = read('cozy-nickname-v2');

  function toast(text) {
    el('feedback').textContent = text;
    toastUntil = performance.now() + 3700;
  }

  function welcome(first) {
    el('first-visit').hidden = !first;
  }
  welcome(!read('cozy-welcomed'));

  function dismissWelcome() {
    welcome(false);
    save('cozy-welcomed', '1');
  }
  el('close-welcome').onclick = dismissWelcome;
  document.querySelectorAll('[data-guide]').forEach((button) => {
    button.onclick = () => {
      guide = button.dataset.guide;
      el('map-panel').hidden = false;
      dismissWelcome();
    };
  });

  function send(message) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  const voice = createVoice(send, toast);
  async function toggleVoice() {
    if (!self) return;
    if (voice.enabled) {
      voice.stop();
      setVoiceLabel();
      return;
    }
    el('voice').disabled = true;
    try { await voice.start(); } catch (error) { toast(error.message || 'Không mở được micro.'); }
    el('voice').disabled = false;
    setVoiceLabel();
  }
  function setVoiceLabel() {
    el('voice').hidden = !self;
    el('voice').textContent = voice.enabled ? 'Mic bật' : 'Mic tắt';
    el('voice').setAttribute('aria-pressed', String(voice.enabled));
  }

  function clearRemote() {
    for (const entry of remotes.values()) discardActor(entry.actor);
    remotes.clear();
  }

  function resetOnline() {
    voice.stop();
    connecting = false;
    self = undefined;
    authoritative = undefined;
    remoteCount = 0;
    offset = 0;
    player = solo;
    lastNotice = player.noticeId;
    clearRemote();
    setVoiceLabel();
    el('network').textContent = 'Chơi solo';
    el('join').disabled = el('register').disabled = false;
  }

  function disconnect() {
    if (socket) {
      const previous = socket;
      socket = undefined;
      previous.close();
    }
    resetOnline();
  }

  function socketURL(value) {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol === 'https:') url.protocol = 'wss:';
    if (url.protocol === 'http:' && loopback) url.protocol = 'ws:';
    if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && loopback)) throw new Error('Dùng địa chỉ HTTPS của máy chủ.');
    if (url.username || url.password) throw new Error('Địa chỉ máy chủ chỉ cần tên miền và cổng.');
    url.pathname = '/city';
    url.search = '';
    url.hash = '';
    return url.href;
  }

  function storeRemoteStates(list, timestamp) {
    const present = new Set();
    for (const state of list) {
      present.add(state.id);
      if (!remotes.has(state.id)) {
        const index = parseInt(state.id.slice(0, 4), 16);
        const actor = makeActor(root, clothes[index % clothes.length], skins[index % skins.length], state.name, index);
        animateActor(actor, state, 0, 0, true);
        remotes.set(state.id, { actor, frames: [] });
      }
      const frames = remotes.get(state.id).frames;
      frames.push({ ...state, timestamp });
      if (frames.length > 5) frames.shift();
    }
    for (const [id, entry] of remotes) {
      if (present.has(id)) continue;
      discardActor(entry.actor);
      remotes.delete(id);
    }
  }

  el('connect-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (connecting) return;
    const endpoint = el('endpoint').value.trim();
    let url;
    try { url = socketURL(endpoint); } catch (error) {
      el('connection-status').textContent = error.message;
      return;
    }
    disconnect();
    const name = el('nickname').value.trim();
    const mode = event.submitter?.value === 'register' ? 'register' : 'login';
    let credential = { type: 'join', name, mode, password: el('password').value };
    if (!/^[a-zA-Z0-9_.-]{3,20}$/.test(name)) {
      el('connection-status').textContent = 'Tên 3–20 ký tự, dùng chữ cái, số, dấu chấm, gạch dưới hoặc gạch ngang.';
      return;
    }
    connecting = true;
    el('join').disabled = el('register').disabled = true;
    el('connection-status').textContent = 'Đang kết nối…';
    const connection = new WebSocket(url);
    socket = connection;
    let reason = '';
    const deadline = setTimeout(() => {
      reason = 'Kết nối quá thời gian.';
      connection.close();
    }, 11000);
    connection.addEventListener('open', () => {
      send(credential);
      credential = null;
      el('password').value = '';
    });
    connection.addEventListener('message', ({ data }) => {
      if (socket !== connection) return;
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      const arrival = Date.now();
      if (msg.type === 'welcome') {
        clearTimeout(deadline);
        offset = msg.now - arrival;
        serverClock = msg.worldTime;
        self = msg.id;
        connecting = false;
        player = msg.player;
        authoritative = msg.player;
        lastNotice = player.noticeId;
        animateActor(local, player, 0, 0, true);
        voice.configure(self, msg.iceServers);
        setVoiceLabel();
        save('cozy-endpoint-v2', endpoint);
        save('cozy-nickname-v2', name);
        online.close();
        el('join').disabled = el('register').disabled = false;
        if (msg.firstVisit) welcome(true);
        else dismissWelcome();
        toast(msg.firstVisit ? 'Chào cư dân mới · 120 xu vào túi' : 'Chào mừng bạn trở lại, ' + player.name + '!');
      } else if (msg.type === 'state' && self) {
        offset += ((msg.now - arrival) - offset) * 0.08;
        serverClock = msg.worldTime;
        if (msg.self.vehicle !== player.vehicle || Math.hypot(msg.self.x - player.x, msg.self.z - player.z) > 4) {
          player = msg.self;
        } else {
          const { x, z, a, pace } = player;
          player = { ...msg.self, x, z, a, pace };
        }
        authoritative = msg.self;
        remoteCount = msg.count;
        storeRemoteStates(msg.players, msg.now);
        voice.sync(msg.self, msg.players);
      } else if (msg.type === 'signal') void voice.signal(msg.from, msg.data);
      else if (msg.type === 'error') reason = msg.message;
    });
    connection.addEventListener('close', () => {
      clearTimeout(deadline);
      credential = null;
      if (socket !== connection) return;
      const wasOnline = Boolean(self);
      socket = undefined;
      resetOnline();
      const message = reason || (wasOnline ? 'Đã mất kết nối. Bạn đang ở chế độ solo.' : 'Không kết nối được máy chủ.');
      el('connection-status').textContent = message;
      toast(message);
    });
  });

  el('network').onclick = () => {
    dismissWelcome();
    el('connection-status').textContent = self ? 'Đang chơi online cùng ' + Math.max(0, remoteCount - 1) + ' cư dân khác.' : '';
    online.showModal();
  };
  el('close-settings').onclick = () => online.close();
  el('solo').onclick = () => { disconnect(); online.close(); };
  el('map-toggle').onclick = () => { el('map-panel').hidden = !el('map-panel').hidden; };
  el('close-merchant').onclick = () => merchant.close();
  el('close-bag').onclick = () => bag.close();
  el('bag-toggle').onclick = () => {
    const { rod, bait, basket, diveKit, fish, pearls } = player.bag;
    const items = [rod && 'Cần câu tre', bait && 'Mồi câu ×' + bait, basket && 'Rổ cá (' + fish + '/12)', diveKit && 'Kính lặn', pearls && 'Ngọc trai ×' + pearls].filter(Boolean);
    el('bag-contents').textContent = items.length ? items.join(' · ') : 'Túi đang trống. Bác Hải bán đồ câu cá ở bãi biển.';
    bag.showModal();
  };
  el('voice').onclick = () => void toggleVoice();

  function perform(action) {
    if (self) send({ type: 'use', action });
    else usePlace(player, Date.now(), action);
  }

  const lines = {
    cafe: 'Chào bạn! Khách vừa gọi cà phê. Tới đây xin việc, rồi ghé nhận ca lúc bạn rảnh.',
    tea: 'Ở đây có ca pha trà sữa. Khi tích đủ vốn, bạn có thể mở quầy của riêng mình.',
    fish: 'Sáng nay cá sát bờ. Mang theo cần, mồi và rổ. Có cá thì đem lại đây tôi thu mua.',
    port: 'Thuê thuyền rồi chạy ra phao ngoài khơi. Tôi có kính lặn và thu mua ngọc trai.',
    courier: 'Có đơn chuyển lên nhà trên đồi. Rảnh thì nhận và giao lúc bạn muốn.',
    police: 'Có cư dân báo mất đồ ở quảng trường trên đồi. Ghé hỏi thăm họ nhé.',
    garage: 'Tiệm đang có xe chờ sửa. Đăng ký vào làm rồi nhận ca bất cứ lúc nào.',
    clinic: 'Trạm y tế đang nhận người trực. Nếu bạn bị thương, tôi cũng có thể khám cho bạn.'
  };
  function updateMerchant(place) {
    const options = placeMenu(player, place);
    const signature = place.id + JSON.stringify(options) + String(player.task?.id);
    if (signature === merchantSignature) return;
    merchantSignature = signature;
    el('merchant-name').textContent = shopkeepers[place.id] + ' · ' + place.name;
    el('merchant-line').textContent = player.task ? 'Bạn đang làm việc. Có thể đóng hộp thoại để xem tiến độ.' : lines[place.id] || place.hint;
    const list = el('merchant-options');
    list.replaceChildren(...options.map((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = option.label;
      button.disabled = Boolean(player.task);
      button.onclick = () => {
        perform(option.id);
        if (option.id === 'work') merchant.close();
      };
      return button;
    }));
  }

  function interact() {
    if (online.open || bag.open || merchant.open || player.task) return;
    const place = nearby(player);
    if (place?.id === guide) guide = '';
    if (player.vehicle === 'bike' || !shopkeepers[place?.id]) {
      if (place || player.vehicle === 'bike') perform('work');
      return;
    }
    merchantId = place.id;
    merchantSignature = '';
    updateMerchant(place);
    merchant.showModal();
  }

  function modalOpen() { return online.open || merchant.open || bag.open; }
  el('interact').onclick = interact;
  const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
  window.addEventListener('keydown', (event) => {
    if (modalOpen()) return;
    if (event.code === 'KeyE' && !event.repeat) interact();
    if (!movement.has(event.code)) return;
    keys.add(event.code);
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  function release() {
    keys.clear();
    sprint = false;
    resetJoystick();
    el('run').classList.remove('active');
  }
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      release();
      voice.stop();
      setVoiceLabel();
      saveSolo();
    }
  });
  for (const dialog of [merchant, online, bag]) dialog.addEventListener('close', release);

  const joystick = el('joystick');
  let joystickId;
  function resetJoystick() {
    joystickId = undefined;
    joyX = joyZ = 0;
    joystick.firstElementChild.style.transform = 'translate(-50%,-50%)';
  }
  function joystickMove(event) {
    if (event.pointerId !== joystickId) return;
    const rect = joystick.getBoundingClientRect();
    const dx = (event.clientX - rect.left - rect.width / 2) / 37;
    const dy = (event.clientY - rect.top - rect.height / 2) / 37;
    const len = Math.max(1, Math.hypot(dx, dy));
    joyX = dx / len;
    joyZ = dy / len;
    joystick.firstElementChild.style.transform = 'translate(-50%,-50%) translate(' + joyX * 32 + 'px,' + joyZ * 32 + 'px)';
  }
  joystick.addEventListener('pointerdown', (event) => {
    if (joystickId !== undefined) return;
    joystickId = event.pointerId;
    joystick.setPointerCapture(joystickId);
    joystickMove(event);
  });
  joystick.addEventListener('pointermove', joystickMove);
  joystick.addEventListener('lostpointercapture', (event) => {
    if (event.pointerId === joystickId) resetJoystick();
  });
  const run = el('run');
  run.addEventListener('pointerdown', (event) => {
    run.setPointerCapture(event.pointerId);
    sprint = true;
    run.classList.add('active');
  });
  run.addEventListener('lostpointercapture', () => {
    sprint = false;
    run.classList.remove('active');
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (drag) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('lostpointercapture', (event) => {
    if (event.pointerId === drag?.id) drag = undefined;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    yaw -= (event.clientX - drag.x) * 0.006;
    pitch = clamp(pitch + (event.clientY - drag.y) * 0.005, 0.12, 0.78);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  canvas.addEventListener('wheel', (event) => {
    zoom = clamp(zoom + event.deltaY * 0.006, 3.1, 13.5);
    event.preventDefault();
  }, { passive: false });

  const down = (one, two) => Number(keys.has(one) || keys.has(two));
  function input() {
    if (modalOpen()) return inputFrom(null);
    const x = joyX + down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
    const z = joyZ + down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp');
    return inputFrom({
      x: x * Math.cos(yaw) + z * Math.sin(yaw),
      z: -x * Math.sin(yaw) + z * Math.cos(yaw),
      run: sprint || keys.has('ShiftLeft') || keys.has('ShiftRight')
    });
  }

  const map = el('map');
  const ctx = map.getContext('2d');
  const mapX = (x) => (x + 49) * (map.width / 98);
  const mapY = (z) => (z + 43) * (map.height / 207);
  function mapDraw() {
    const w = map.width, h = map.height;
    ctx.fillStyle = '#83a793';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7ba4aa';
    ctx.fillRect(0, mapY(WATER), w, h);
    ctx.fillStyle = '#b7ab8a';
    ctx.fillRect(mapX(-20), 0, mapX(23) - mapX(-20), mapY(39));
    ctx.strokeStyle = '#e5d0a7';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(mapX(4), 0);
    ctx.lineTo(mapX(4), mapY(43));
    ctx.bezierCurveTo(mapX(12), mapY(54), mapX(-5), mapY(81), mapX(3), mapY(104));
    ctx.stroke();
    for (const place of places) {
      ctx.fillStyle = place.color;
      ctx.beginPath();
      ctx.arc(mapX(place.x), mapY(place.z), place.id === guide ? 5 : 2.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(mapX(player.x), mapY(player.z));
    ctx.rotate(-player.a);
    ctx.fillStyle = '#283e37';
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-4, -4);
    ctx.lineTo(4, -4);
    ctx.fill();
    ctx.restore();
  }
  map.onclick = (event) => {
    const rect = map.getBoundingClientRect();
    const x = (event.clientX - rect.left) * map.width / rect.width;
    const y = (event.clientY - rect.top) * map.height / rect.height;
    const nearest = [...places].sort((a, b) => Math.hypot(mapX(a.x) - x, mapY(a.z) - y) - Math.hypot(mapX(b.x) - x, mapY(b.z) - y))[0];
    guide = guide === nearest.id ? '' : nearest.id;
  };

  function syncHUD(now, time) {
    el('money').textContent = player.money;
    for (const id of ['hp', 'food', 'energy']) el(id).value = player[id];
    const district = player.z > WATER ? 'Ngoài khơi' : player.z > 92 ? 'Bãi biển Vịnh Mây' : player.z > 39 ? 'Đồi Hoa Sim' : 'Phố Cozy';
    el('district').textContent = district;
    const hour = (time / DAY_SECONDS * 24 + 7) % 24;
    el('time').textContent = String(Math.floor(hour)).padStart(2, '0') + ':' + String(Math.floor((hour % 1) * 60)).padStart(2, '0');
    el('network').textContent = self ? 'Online · ' + Math.max(1, remoteCount) : 'Chơi solo';
    const place = nearby(player);
    if (merchant.open && player.vehicle !== 'bike') {
      if (place?.id !== merchantId) merchant.close();
      else updateMerchant(place);
    }
    const target = places.find((entry) => entry.id === (guide || (player.contract === 'courier' ? 'delivery' : player.contract === 'police' ? 'incident' : '')));
    el('waypoint').textContent = target ? target.name + ' · ' + Math.round(Math.hypot(player.x - target.x, player.z - target.z)) + ' m' : 'Khám phá tự do';
    if (!el('map-panel').hidden) mapDraw();
    const action = el('interact');
    action.disabled = (!place && player.vehicle !== 'bike') || Boolean(player.task);
    action.textContent = player.vehicle === 'bike' ? 'Xuống xe' : place ? (shopkeepers[place.id] ? 'Nói chuyện' : place.hint) : 'Tương tác';
    el('job').hidden = !player.task;
    if (player.task) {
      const activity = places.find((entry) => entry.id === player.task.id);
      el('job-title').textContent = activity.hint;
      el('job-progress').value = clamp(1 - (player.task.end - now) / (1000 * activity.duration), 0, 1);
    }
    if (lastNotice !== player.noticeId) {
      lastNotice = player.noticeId;
      toast(player.notice);
      if (merchant.open) el('merchant-line').textContent = player.notice;
    }
    if (performance.now() > toastUntil) el('feedback').textContent = '';
  }

  const target = new T.Vector3(), cameraGoal = new T.Vector3(), view = new T.Vector3();
  const night = new T.Color('#233650'), dawn = new T.Color('#e8abd0'), day = new T.Color('#a5d9e8');
  const nightFog = new T.Color('#39465d'), dayFog = new T.Color('#aacbd0');
  const warm = new T.Color('#ffd6ae'), cool = new T.Color('#b1c3ef');
  function atmosphere(time) {
    const angle = (time / DAY_SECONDS + 7 / 24) * Math.PI * 2 - Math.PI / 2;
    const sun = Math.sin(angle);
    const daylight = T.MathUtils.smoothstep(sun, -0.18, 0.66);
    sky.copy(night).lerp(day, daylight).lerp(dawn, 0.44 * (1 - Math.min(1, Math.abs(sun) * 3)));
    root.fog.color.copy(nightFog).lerp(dayFog, daylight);
    sunlight.color.copy(cool).lerp(warm, daylight);
    sunlight.intensity = 0.30 + daylight * 3.35;
    ambient.intensity = 0.58 + daylight * .77;
    city.sea.material.uniforms.light.value = daylight;
    city.clouds.opacity = .16 + daylight * .62;
  }

  function resize() {
    camera.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    camera.fov = camera.aspect < 0.88 ? 63 : 56;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  }
  function saveSolo() {
    const { money, jobs, bag: inventory, teaOwner } = solo;
    save(saveKey, JSON.stringify({ money, jobs, bag: inventory, teaOwner }));
  }
  window.addEventListener('resize', resize);
  window.addEventListener('pagehide', saveSolo);
  canvas.addEventListener('webglcontextlost', () => toast('Đồ họa đã ngắt. Hãy mở lại game.'));
  resize();
  animateActor(local, player, 0, 0, true);
  const interpolate = {};
  renderer.setAnimationLoop((frame) => {
    const elapsed = frame - lastFrame;
    const dt = clamp(elapsed / 1000, 0, 0.062);
    lastFrame = frame;
    if (document.hidden || !dt) return;
    const now = Date.now() + offset;
    const currentInput = input();
    if (self) {
      if (frame - lastInput > 48) {
        send({ type: 'input', ...currentInput });
        lastInput = frame;
      }
      movePlayer(player, currentInput, dt);
      if (player.pace < 0.05 && authoritative) {
        player.x += (authoritative.x - player.x) * Math.min(1, dt * 8);
        player.z += (authoritative.z - player.z) * Math.min(1, dt * 8);
      }
    } else {
      tickPlayer(solo, currentInput, dt, now);
      soloClock += dt * 1000;
    }
    const time = (self ? serverClock : soloClock) / 1000;
    animateActor(local, player, dt, time);
    for (let i = 0; i < walkers.length; i++) {
      const state = npcPosition(i, time * 1000);
      const actor = walkers[i];
      actor.root.visible = Math.hypot(state.x - player.x, state.z - player.z) < 42;
      if (actor.root.visible) animateActor(actor, state, dt, time, actor.root.position.lengthSq() === 0);
      customerBubbles[i].visible = state.waiting && Math.hypot(state.x - player.x, state.z - player.z) < 11;
    }
    for (const { actor, state } of managers) actor.root.visible = Math.hypot(state.x - player.x, state.z - player.z) < 34;
    for (const { actor, frames } of remotes.values()) {
      const renderTime = now - 142;
      const upper = frames.findIndex((sample) => sample.timestamp >= renderTime);
      const end = frames[upper < 0 ? frames.length - 1 : upper];
      const start = frames[Math.max(0, upper - 1)] || end;
      const blend = end === start || upper < 0 ? 1 : clamp((renderTime - start.timestamp) / (end.timestamp - start.timestamp), 0, 1);
      Object.assign(interpolate, end, { x: T.MathUtils.lerp(start.x, end.x, blend), z: T.MathUtils.lerp(start.z, end.z, blend) });
      animateActor(actor, interpolate, dt, time);
    }

    target.copy(local.root.position);
    target.y += 1.20;
    cameraGoal.copy(target);
    cameraGoal.x += Math.sin(yaw) * zoom * Math.cos(pitch);
    cameraGoal.z += Math.cos(yaw) * zoom * Math.cos(pitch);
    cameraGoal.y += Math.sin(pitch) * zoom + 0.7;
    cameraGoal.y = Math.max(cameraGoal.y, height(cameraGoal.x, cameraGoal.z) + 1.4);
    const smoothCamera = camera.position.lengthSq() ? 1 - Math.exp(-dt * 12) : 1;
    camera.position.lerp(cameraGoal, smoothCamera);
    view.copy(target);
    view.x -= Math.sin(yaw) * 1.15;
    view.z -= Math.cos(yaw) * 1.15;
    camera.lookAt(view);
    if (frame - lastEnvironment > 145) {
      lastEnvironment = frame;
      atmosphere(time);
      for (const { label, halo, place } of city.markers) {
        const distance = Math.hypot(place.x - player.x, place.z - player.z);
        label.visible = distance < 16 || (guide === place.id && distance < 46);
        halo.visible = distance < 26;
      }
    }
    city.sea.material.uniforms.time.value = time;
    city.moored.position.y = .10 + Math.sin(time * 1.7) * .035;
    if (frame - lastHUD > 110) {
      syncHUD(now, time);
      lastHUD = frame;
    }
    if (frame - lastSave > 5000) {
      saveSolo();
      lastSave = frame;
    }
    slowFrames = elapsed > 39 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
    if (slowFrames > 70 && ratio > 0.9) {
      ratio = Math.max(0.8, ratio - 0.16);
      slowFrames = 0;
      resize();
    }
    lightFrame(camera, local.root.position, city.sea.material.uniforms.light.value, time);
    renderer.render(root, camera);
  });
}
