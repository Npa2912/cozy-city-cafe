export const SPAWN = { x: 4, z: 9 };
export const WATER = 106;
export const DAY_SECONDS = 720;
export const VOICE_RANGE = 18;

export const places = [
  { id: 'cafe', name: 'Cà phê Cozy', x: -1.5, z: 0, color: '#f0b96b', hint: 'Pha một ly cho khách', duration: 4, wage: 24 },
  { id: 'tea', name: 'Trà sữa Mây', x: 12, z: -18, color: '#ef96c3', hint: 'Mở quầy và phục vụ trà sữa', duration: 5, wage: 30 },
  { id: 'food', name: 'Bếp phố', x: 11, z: 13, color: '#f7aa6e', hint: 'Ăn và uống · 12 xu' },
  { id: 'courier', name: 'Trạm giao hàng', x: 12, z: 27, color: '#74bde6', hint: 'Nhận đơn giao hàng lên đồi' },
  { id: 'garage', name: 'Tiệm sửa xe', x: -6, z: 29, color: '#f3b759', hint: 'Sửa xe cho khách', duration: 6, wage: 36 },
  { id: 'bike', name: 'Bãi xe máy', x: 1, z: 28, color: '#f3b759', hint: 'Lên xe máy' },
  { id: 'lottery', name: 'Quầy vé số', x: 9, z: 20, color: '#ec8db2', hint: 'Mua vé may mắn · 10 xu' },
  { id: 'police', name: 'Đồn công an', x: -13, z: 49, color: '#9bb2ff', hint: 'Nhận tin báo và đi tuần' },
  { id: 'clinic', name: 'Trạm y tế', x: 14, z: 49, color: '#f0a8a4', hint: 'Trực ca, chăm sóc bệnh nhân', duration: 7, wage: 44 },
  { id: 'delivery', name: 'Nhà trên đồi', x: -2, z: 71, color: '#83c8ee', hint: 'Giao hàng cho cư dân' },
  { id: 'incident', name: 'Quảng trường đồi', x: 13, z: 75, color: '#e1a668', hint: 'Hỏi Vy và thu hồi kiện hàng thất lạc' },
  { id: 'fish', name: 'Cầu câu cá', x: -9, z: 103, color: '#90d5be', hint: 'Thả câu', duration: 8, wage: 29 },
  { id: 'port', name: 'Bến Vịnh Mây', x: 3, z: 104, color: '#87cdd4', hint: 'Thuê thuyền · 18 xu' },
  { id: 'dive', name: 'Bãi ngọc trai', x: -18, z: 133, color: '#bda8ed', hint: 'Lặn tìm ngọc trai', duration: 9, wage: 61 },
  { id: 'hunt', name: 'Vùng đánh bắt', x: 19, z: 137, color: '#8ad9d0', hint: 'Thả lưới ngoài khơi', duration: 8, wage: 48 }
];

const buildings = [
  [-9.4, -3.4, -14.8, 4.6], [-10, -4.7, 2, 10],
  [-9, -4, -23, -15], [-10.2, -3.8, -27, -21],
  [14.8, 24.5, 4.4, 13.7], [11, 17, -22, -19.8],
  [11, 17, -34, -27], [-2, 2, -15, -10],
  [-18, -9, 27, 32], [14.3, 21, 25, 31],
  [-19, -10, 51.5, 57], [10, 19, 51.5, 57], [-7, 3, 73, 80]
];

export const shopkeepers = {
  cafe: 'Chị Lam', tea: 'Bạn Mây', food: 'Chú Bếp', courier: 'Anh Phúc',
  garage: 'Chú Tâm', bike: 'Anh Sơn', lottery: 'Cô Hạnh', police: 'Đội trưởng An',
  clinic: 'Bác sĩ Linh', delivery: 'Cô Mai', incident: 'Cư dân Vy', fish: 'Bác Hải',
  port: 'Chị San'
};
export const startingMoney = 120;
const jobIds = new Set(['cafe', 'tea', 'garage', 'courier', 'police', 'clinic']);
const items = {
  rod: { label: 'Cần câu tre', price: 22 },
  bait: { label: 'Mồi câu ×3', price: 9 },
  basket: { label: 'Rổ đựng cá', price: 15 },
  diveKit: { label: 'Kính lặn', price: 30 }
};

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const smooth = (n) => {
  n = clamp(n, 0, 1);
  return n * n * (3 - 2 * n);
};

export function height(x, z) {
  if (z < 39) return x < -0.6 || x > 8.65 ? 0.21 : 0;
  if (z >= WATER) return 0;
  const inland = smooth((z - 39) / 16) * (1 - smooth((z - 87) / 19));
  const hill = 5.5 + 2.8 * Math.cos(x * 0.07) + 1.8 * Math.sin(z * 0.19 + x * 0.09);
  return 0.12 + inland * hill + 2.5 * inland * smooth((Math.abs(x) - 19) / 17);
}

export function nearby(player) {
  let best;
  let distance = 4;
  for (const place of places) {
    if (player.vehicle !== 'boat' && place.z > WATER) continue;
    if (player.vehicle === 'boat' && place.z < WATER && place.id !== 'port') continue;
    const gap = Math.hypot(place.x - player.x, place.z - player.z);
    if (gap < distance) {
      distance = gap;
      best = place;
    }
  }
  return best;
}

export function newPlayer(name = 'Khách', saved = {}) {
  const money = Number.isSafeInteger(saved.money) ? clamp(saved.money, 0, 10000000) : startingMoney;
  return {
    name, ...SPAWN, a: Math.PI, pace: 0, hp: 100, food: 100, energy: 100,
    money, vehicle: '', task: null, contract: '', notice: '', noticeId: 0,
    jobs: Array.isArray(saved.jobs) ? saved.jobs.filter((id) => jobIds.has(id)) : [],
    bag: Object.fromEntries(['rod', 'bait', 'basket', 'diveKit', 'fish', 'pearls'].map((id) =>
      [id, Number.isSafeInteger(saved.bag?.[id]) ? clamp(saved.bag[id], 0, 999) : 0])),
    teaOwner: saved.teaOwner === true,
    readyAt: 0, ticketAt: 0
  };
}

function notify(player, notice) {
  player.notice = notice;
  player.noticeId++;
}

export function inputFrom(value) {
  const x = Number.isFinite(value?.x) ? clamp(value.x, -1, 1) : 0;
  const z = Number.isFinite(value?.z) ? clamp(value.z, -1, 1) : 0;
  const length = Math.max(1, Math.hypot(x, z));
  return { x: x / length, z: z / length, run: value?.run === true };
}

function inside(x, z) {
  return buildings.some(([left, right, top, bottom]) =>
    x >= left - 0.35 && x <= right + 0.35 && z >= top - 0.35 && z <= bottom + 0.35);
}

export function movePlayer(player, input, dt) {
  const strength = 0.48 + 0.52 * Math.min(1, player.energy / 26);
  const speed = (player.vehicle === 'boat' ? 10.5 : player.vehicle === 'bike' ? 13.5 : input.run ? 6.2 : 4.2) * strength;
  const minX = player.z < 39 ? -19 : -44;
  const maxX = player.z < 39 ? 22 : 44;
  const minZ = player.vehicle === 'boat' ? WATER : -37;
  const maxZ = player.vehicle === 'boat' ? 160 : WATER - 0.4;
  const nx = clamp(player.x + input.x * speed * dt, minX, maxX);
  const nz = clamp(player.z + input.z * speed * dt, minZ, maxZ);
  const oldX = player.x;
  const oldZ = player.z;
  if (!inside(nx, player.z)) player.x = nx;
  if (!inside(player.x, nz) && (nz >= 39 || (player.x >= -19 && player.x <= 22))) player.z = nz;
  const distance = Math.hypot(oldX - player.x, oldZ - player.z);
  player.pace = dt ? distance / dt : 0;
  if (distance > 0.0001) player.a = Math.atan2(player.x - oldX, player.z - oldZ);
}

export function tickPlayer(player, input, dt, now) {
  movePlayer(player, input, dt);
  player.food = clamp(player.food - dt * (player.pace > 0.1 ? 0.32 : 0.14), 0, 100);
  const drain = player.food <= 0 ? 1.1 : input.run && !player.vehicle && player.pace > 0.1 ? 1.9 : -0.85;
  player.energy = clamp(player.energy - dt * drain, 0, 100);
  if (player.food === 0) player.hp = Math.max(0, player.hp - dt * (player.energy === 0 ? 0.9 : 0.32));
  if (!player.hp) {
    const { noticeId } = player;
    Object.assign(player, newPlayer(player.name, { ...player, money: Math.max(0, player.money - 10) }), { noticeId, hp: 70 });
    notify(player, 'Bạn tỉnh lại ở trung tâm. Chi phí cấp cứu 10 xu.');
    return;
  }
  if (!player.task) return;
  if (nearby(player)?.id !== player.task.id) {
    player.task = null;
    notify(player, 'Công việc đã dừng vì bạn rời khỏi khu vực.');
  } else if (now >= player.task.end) {
    const place = places.find((entry) => entry.id === player.task.id);
    let result;
    if (place.id === 'fish' || place.id === 'hunt') {
      const count = place.id === 'hunt' ? 3 : 1;
      const caught = Math.min(count, 12 - player.bag.fish);
      player.bag.fish += caught;
      result = 'Đã bắt được ' + caught + ' cá. Bán cho bác Hải ở bãi biển.';
    } else if (place.id === 'dive') {
      player.bag.pearls += 1;
      result = 'Tìm thấy một viên ngọc. Chị San có thể mua lại.';
    } else {
      const wage = place.wage + (player.teaOwner && place.id === 'tea' ? 21 : 0);
      player.money += wage;
      result = 'Hoàn thành công việc · +' + wage + ' xu';
    }
    if (place.id === 'clinic') player.hp = Math.min(100, player.hp + 25);
    player.task = null;
    player.readyAt = now + 1200;
    notify(player, result);
  }
}

export function placeMenu(player, place = nearby(player)) {
  if (!place || player.vehicle === 'bike') return [];
  const options = [{ id: 'work', label: place.hint }];
  if (jobIds.has(place.id) && !player.jobs.includes(place.id)) {
    options[0] = { id: 'apply', label: ({
      cafe: 'Xin việc pha chế', tea: 'Xin việc ở quán trà sữa', garage: 'Xin việc sửa xe',
      courier: 'Đăng ký làm shipper', clinic: 'Đăng ký trực trạm y tế', police: 'Đăng ký đi tuần'
    })[place.id] };
  }
  if (place.id === 'fish') {
    options.unshift(...['rod', 'bait', 'basket'].map((id) => ({ id, label: items[id].label + ' · ' + items[id].price + ' xu' })));
    options.push({ id: 'sellFish', label: 'Bán cá · 21 xu/con (' + player.bag.fish + ')' });
  }
  if (place.id === 'port') {
    if (player.vehicle === 'boat') return [{ id: 'work', label: 'Trả thuyền' }];
    options.push({ id: 'diveKit', label: 'Kính lặn · 30 xu' },
      { id: 'sellPearls', label: 'Bán ngọc · 64 xu/viên (' + player.bag.pearls + ')' });
  }
  if (place.id === 'tea' && !player.teaOwner) options.push({ id: 'license', label: 'Mở quầy trà sữa của bạn · 200 xu' });
  if (place.id === 'clinic') options.push({ id: 'heal', label: 'Khám và hồi máu · 16 xu' });
  return options;
}

export function usePlace(player, now, action = 'work', random = Math.random) {
  const place = nearby(player);
  if (player.task || now < player.readyAt) return;
  player.readyAt = now + 450;
  if (player.vehicle === 'bike') {
    player.vehicle = '';
    return notify(player, 'Đã xuống xe máy.');
  }
  if (!place) return notify(player, 'Hãy đến gần một địa điểm để tương tác.');
  if (!placeMenu(player, place).some((option) => option.id === action)) return;
  if (action === 'apply') {
    player.jobs.push(place.id);
    return notify(player, shopkeepers[place.id] + ' đã nhận bạn. Ghé lại bất cứ khi nào muốn nhận ca.');
  }
  if (items[action]) {
    const item = items[action];
    if (action !== 'bait' && player.bag[action]) return notify(player, 'Bạn đã có ' + item.label.toLowerCase() + '.');
    if (action === 'bait' && player.bag.bait >= 30) return notify(player, 'Bạn còn đủ mồi cho nhiều lượt câu.');
    if (player.money < item.price) return notify(player, 'Bạn cần ' + item.price + ' xu.');
    player.money -= item.price;
    player.bag[action] += action === 'bait' ? 3 : 1;
    return notify(player, 'Đã mua ' + item.label.toLowerCase() + '.');
  }
  if (action === 'sellFish' || action === 'sellPearls') {
    const id = action === 'sellFish' ? 'fish' : 'pearls';
    if (!player.bag[id]) return notify(player, 'Túi của bạn đang trống.');
    const sale = player.bag[id] * (id === 'fish' ? 21 : 64);
    player.bag[id] = 0;
    player.money += sale;
    return notify(player, 'Đã bán · +' + sale + ' xu');
  }
  if (action === 'license') {
    if (player.money < 200) return notify(player, 'Bạn cần 200 xu để mở quầy.');
    player.money -= 200;
    player.teaOwner = true;
    if (!player.jobs.includes('tea')) player.jobs.push('tea');
    return notify(player, 'Quầy trà sữa đã mở. Mỗi ca phục vụ nhận thêm 21 xu.');
  }
  if (action === 'heal') {
    if (player.hp === 100) return notify(player, 'Bạn đang khỏe.');
    if (player.money < 16) return notify(player, 'Bạn cần 16 xu để khám.');
    player.money -= 16;
    player.hp = 100;
    return notify(player, 'Bác sĩ đã chăm sóc và hồi đầy máu cho bạn.');
  }
  if (place.id === 'fish') {
    if (!player.bag.rod || !player.bag.basket || !player.bag.bait) return notify(player, 'Cần cần câu, rổ và mồi trước khi thả câu.');
    if (player.bag.fish >= 12) return notify(player, 'Rổ đã đầy.');
    player.bag.bait -= 1;
  }
  if (place.id === 'hunt' && (!player.bag.basket || player.bag.fish >= 12)) {
    return notify(player, 'Mang theo rổ còn chỗ để đựng cá.');
  }
  if (place.id === 'dive' && !player.bag.diveKit) return notify(player, 'Mua kính lặn ở bến thuyền trước.');
  if (place.id === 'port') {
    if (player.vehicle === 'boat') {
      Object.assign(player, { vehicle: '', x: 3, z: 104 });
      return notify(player, 'Đã trả thuyền.');
    }
    if (player.money < 18) return notify(player, 'Bạn cần 18 xu để thuê thuyền.');
    player.money -= 18;
    Object.assign(player, { vehicle: 'boat', x: 3, z: 107, a: 0 });
    return notify(player, 'Đã thuê thuyền. Ra vùng đánh bắt hoặc bãi ngọc trai.');
  }
  if (place.id === 'bike') {
    player.vehicle = 'bike';
    return notify(player, 'Đã lên xe máy. Bấm tương tác để xuống.');
  }
  if (place.id === 'food') {
    if (player.money < 12) return notify(player, 'Bạn cần 12 xu để mua bữa ăn.');
    player.money -= 12;
    player.food = Math.min(100, player.food + 55);
    player.energy = Math.min(100, player.energy + 45);
    player.hp = Math.min(100, player.hp + 12);
    return notify(player, 'Bạn đã ăn bánh và uống nước.');
  }
  if (place.id === 'lottery') {
    if (player.money < 10) return notify(player, 'Bạn cần 10 xu để mua vé.');
    if (now < player.ticketAt) return notify(player, 'Quầy mở đợt vé mới sau ít giây.');
    player.ticketAt = now + 12000;
    player.money -= 10;
    if (random() < 0.15) {
      player.money += 50;
      return notify(player, 'Trúng vé số · +50 xu!');
    }
    return notify(player, 'Vé lần này không trúng.');
  }
  if (place.id === 'courier' || place.id === 'police') {
    if (player.contract) return notify(player, 'Bạn đang có một nhiệm vụ chưa hoàn thành.');
    player.contract = place.id;
    return notify(player, place.id === 'courier' ? 'Mang đơn đến nhà trên đồi.' : 'Có tin báo mất đồ. Đến quảng trường đồi.');
  }
  if (place.id === 'delivery' || place.id === 'incident') {
    const delivery = place.id === 'delivery';
    if (player.contract !== (delivery ? 'courier' : 'police')) return notify(player, 'Hãy nhận nhiệm vụ tại trạm trước.');
    const reward = delivery ? 55 : 65;
    player.contract = '';
    player.money += reward;
    return notify(player, 'Hoàn thành nhiệm vụ · +' + reward + ' xu');
  }
  player.task = { id: place.id, end: now + place.duration * 1000 };
  notify(player, place.hint + '…');
}

export function npcPosition(index, now) {
  const paths = [
    [[6, 11], [1, 7], [-0.6, 2], [-1.5, 0], [-1.5, 0], [2, 3]],
    [[9, 8], [9, -8], [11, -17], [12, -18], [12, -18], [9, -10]],
    [[3, 24], [10, 25], [11, 13], [11, 13], [9, 16]],
    [[4, 36], [9, 49], [14, 49], [14, 49], [4, 55]],
    [[-11, 62], [-12, 50], [-13, 49], [-13, 49], [-9, 54]],
    [[0, 94], [3, 104], [3, 104], [-7, 102], [-9, 103], [-9, 103]]
  ];
  const path = paths[index];
  const phase = (now / 6800 + index * 1.37) % path.length;
  const step = Math.floor(phase);
  const from = path[step];
  const to = path[(step + 1) % path.length];
  const t = phase - step;
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  return { x: from[0] + dx * t, z: from[1] + dz * t, a: Math.atan2(dx, dz), pace: Math.hypot(dx, dz) / 6.8, waiting: !dx && !dz };
}
