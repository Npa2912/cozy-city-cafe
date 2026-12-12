import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildStreet } from './street.js';
import { batchStaticScene } from './batch-static.js';
import { height, places, WATER } from './simulation.js';

const materials = new Map();
const boxGeo = new T.BoxGeometry();
const ballGeo = new T.SphereGeometry(1, 12, 8);
const tubeGeo = new T.CylinderGeometry(1, 1, 1, 10);
const tipGeo = new T.ConeGeometry(1, 1, 9);
const wheelGeo = new T.TorusGeometry(0.28, 0.07, 5, 14);
const ringGeo = new T.RingGeometry(0.76, 1, 32);
const shadowGeo = new T.CircleGeometry(1, 14);
const shadowMat = new T.MeshBasicMaterial({ color: 0x353f47, opacity: 0.22, transparent: true, depthWrite: false });

function surface(color) {
  if (!materials.has(color)) materials.set(color, new T.MeshLambertMaterial({ color }));
  return materials.get(color);
}

function part(group, geometry, color, x, y, z, sx, sy, sz) {
  const object = new T.Mesh(group.userData.batch ? geometry.clone() : geometry, surface(color));
  object.position.set(x, y, z);
  object.scale.set(sx, sy, sz);
  group.add(object);
  return object;
}

function cube(group, color, x, y, z, w, h, d) {
  return part(group, boxGeo, color, x, y, z, w, h, d);
}

function rounded(group, color, x, y, z, sx, sy, sz) {
  return part(group, ballGeo, color, x, y, z, sx, sy, sz);
}

export function board(text, color, width = 4.1) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#242f34';
  ctx.beginPath();
  ctx.roundRect(3, 8, 378, 80, 30);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(35, 48, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff5dc';
  ctx.font = '600 29px system-ui';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 56, 49, 302);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map, depthWrite: false }));
  sprite.scale.set(width, width / 4, 1);
  return sprite;
}

function terrain(scene) {
  const geo = new T.PlaneGeometry(106, 68, 54, 42);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 72);
  const points = geo.attributes.position;
  const colors = [];
  const grass = new T.Color();
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), z = points.getZ(i);
    const y = height(x, z);
    points.setY(i, y - 0.035);
    grass.set(z > 94 ? '#d6c598' : y > 7 ? '#85ad7e' : '#78a887');
    grass.multiplyScalar(0.9 + 0.11 * Math.sin(x * 0.28 + z * 0.71) ** 2);
    colors.push(grass.r, grass.g, grass.b);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const land = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true }));
  land.receiveShadow = true;
  scene.add(land);

  const lane = new T.PlaneGeometry(1, 67, 1, 77);
  lane.rotateX(-Math.PI / 2);
  lane.translate(0, 0, 71.6);
  const vertices = lane.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const z = vertices.getZ(i);
    const x = 3 + Math.sin((z - 38) * 0.10) * 5 + vertices.getX(i) * 4.8;
    vertices.setX(i, x);
    vertices.setY(i, height(x, z) + 0.045);
  }
  lane.computeVertexNormals();
  const path = new T.Mesh(lane, surface('#c3b48f'));
  path.receiveShadow = true;
  scene.add(path);

  const sea = new T.Mesh(new T.PlaneGeometry(310, 195), new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, light: { value: 1 } },
    vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `
      varying vec2 p;
      uniform float time;
      uniform float light;
      void main(){
        float swell=sin(p.y*2.8+sin(p.x*.31+time*.55)*1.9+time*1.2);
        float sparkle=smoothstep(.83,1.,swell)*(.55+.45*sin(p.x*1.2+p.y*.9+time));
        float shore=exp(-abs(p.y-93.)*.13);
        vec3 deep=mix(vec3(.07,.36,.48),vec3(.25,.61,.60),shore);
        gl_FragColor=vec4((deep+sparkle*.12)*(.38+.62*light),1.0);
      }`
  }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -0.025, 202.7);
  scene.add(sea);
  return sea;
}

function cottage(group, x, z, w, d, wall, roof) {
  const y = height(x, z);
  cube(group, '#bbae91', x, y - 0.56, z, w + 0.45, 1.42, d + 0.4);
  cube(group, wall, x, y + 1.45, z, w, 3.5, d);
  cube(group, '#f6dfb1', x, y + 2.8, z, w + 0.4, 0.18, d + 0.45);
  for (const sign of [-1, 1]) {
    const slope = cube(group, roof, x + sign * w * 0.25, y + 3.72, z, w * 0.58, 0.26, d + 0.6);
    slope.rotation.z = -sign * 0.34;
    cube(group, '#f4ddac', x + sign * w * 0.31, y + 1.45, z - d / 2 - 0.06, 1.12, 1.15, 0.21);
    cube(group, '#405e63', x + sign * w * 0.31, y + 1.54, z - d / 2 - 0.18, 0.87, 0.88, 0.09);
  }
  const gable = new T.Shape();
  gable.moveTo(-w * .5, 0);
  gable.lineTo(w * .5, 0);
  gable.lineTo(0, 1.09);
  gable.closePath();
  for (const side of [-1, 1]) {
    const end = new T.Mesh(new T.ShapeGeometry(gable), surface(wall));
    end.position.set(x, y + 3.04, z + side * d * .5);
    end.rotation.y = side < 0 ? Math.PI : 0;
    group.add(end);
  }
  cube(group, '#4f6159', x, y + 0.96, z - d / 2 - 0.06, 1.15, 1.95, 0.18);
}

function coconutPalm(group, x, z, slope) {
  const y = height(x, z);
  const trunk = new T.CatmullRomCurve3([
    new T.Vector3(x, y, z), new T.Vector3(x + slope * .3, y + 1.45, z),
    new T.Vector3(x + slope, y + 3.5, z + .26)
  ]);
  group.add(new T.Mesh(new T.TubeGeometry(trunk, 9, .127, 6, false), surface('#917356')));
  const head = trunk.getPoint(1);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const leaf = new T.BufferGeometry();
    const vertices = [], triangles = [];
    const length = 1.35 + (i % 3) * .18;
    for (let k = 0; k <= 7; k++) {
      const t = k / 7;
      const width = .39 * Math.sin(Math.PI * t) * (1 - .45 * t);
      const lift = .72 * Math.sin(Math.PI * t * .92) - t * .56;
      for (const s of [-1, 0, 1]) {
        vertices.push(head.x + Math.cos(a) * t * length - Math.sin(a) * s * width,
          head.y + lift - Math.abs(s) * width * .32,
          head.z + Math.sin(a) * t * length + Math.cos(a) * s * width);
      }
      if (k > 0) {
        const b = (k - 1) * 3;
        triangles.push(b, b+3, b+1, b+1, b+3, b+4, b+1, b+4, b+2, b+2, b+4, b+5);
      }
    }
    leaf.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    leaf.setIndex(triangles);
    leaf.computeVertexNormals();
    const green = surface(i % 2 ? '#70966c' : '#57876a');
    green.side = T.DoubleSide;
    group.add(new T.Mesh(leaf, green));
  }
}

function wildflowers(group) {
  for (let i = 0; i < 60; i++) {
    const z = 49 + (i * 7.171) % 45;
    const side = i % 2 ? -1 : 1;
    const x = 3 + Math.sin((z - 38) * .1) * 5 + side * (2.95 + (i * 2.25) % 9);
    const y = height(x, z);
    const color = ['#d699ad', '#eed6a3', '#ab9ad4'][i % 3];
    part(group, tubeGeo, '#6e9872', x, y + .14, z, .017, .27, .017);
    rounded(group, color, x, y + .28, z, .112, .059, .099);
    rounded(group, '#f6d19a', x, y + .324, z, .041, .032, .039);
  }
}

function landscape(group) {
  cottage(group, -13.5, 29.5, 8.4, 4.8, '#d8a874', '#865d58');
  cottage(group, 18, 28, 7.2, 5.3, '#8eafb2', '#4d6871');
  cottage(group, -14.5, 54, 8.4, 5, '#93adca', '#536784');
  cottage(group, 14.5, 54, 8.2, 5, '#e7c3a7', '#aa655c');
  cottage(group, -2, 76, 9, 5.5, '#f1ca8e', '#986959');
  for (let index = 0; index < 54; index++) {
    const z = 42 + ((index * 7.31) % 52);
    const x = (index % 2 ? 1 : -1) * (21 + (index * 2.13) % 23);
    const y = height(x, z);
    const size = 0.7 + (index % 5) * 0.17;
    part(group, tubeGeo, '#7a6450', x, y + 0.55 * size, z, 0.15 * size, 1.9 * size, 0.16 * size);
    if (index % 3 === 0) {
      part(group, tipGeo, '#50857b', x, y + 1.8 * size, z, 1.15 * size, 2.5 * size, 1.15 * size);
      part(group, tipGeo, '#75a183', x, y + 2.55 * size, z, 0.8 * size, 2.0 * size, 0.82 * size);
    } else {
      rounded(group, index % 4 === 0 ? '#a9b981' : '#649875', x, y + 1.9 * size, z, 1.2 * size, 1.45 * size, size);
    }
  }
  wildflowers(group);
  for (const [x, z, tilt] of [[-22, 99, .66], [-17, 96, .4], [-13, 98, .34], [10, 94, -.44], [16, 96, -.68], [22, 99, -.46]]) {
    coconutPalm(group, x, z, tilt);
  }
  for (const [x, z] of [[-16, 95], [13, 95], [-13, 81], [9, 68]]) {
    const y = height(x, z);
    cube(group, '#916e56', x, y + .39, z, 2.2, .19, .59);
    cube(group, '#a68161', x, y + .69, z - .30, 2.2, .40, .12);
    for (const dx of [-.73, .73]) cube(group, '#796756', x + dx, y + .16, z, .13, .58, .40);
  }
  for (const x of [-9, 3]) {
    cube(group, '#8d6d56', x, 0.20, 104, 3.7, 0.19, 9);
    for (let i = 0; i < 7; i++) {
      cube(group, '#bb9a73', x, 0.32, 100.2 + i * 1.28, 3.9, 0.08, 1.19);
      for (const side of [-1, 1]) cube(group, '#745845', x + side * 1.9, 0.41, 100.2 + i * 1.28, 0.14, 1.35, 0.14);
    }
  }
  for (const x of [-12, -6, 1, 7, 13]) {
    const z = 99 - Math.abs(x) * 0.18;
    const y = height(x, z);
    const parasol = part(group, tipGeo, '#da8c70', x, y + 1.8, z, 1.35, 0.41, 1.35);
    parasol.rotation.y = x;
    part(group, tubeGeo, '#8e7762', x, y + 0.8, z, 0.045, 1.65, 0.045);
  }
}

function ridges(scene) {
  for (const [x, z, w, d, h, color] of [
    [-60, 58, 24, 25, 14, '#739389'], [59, 59, 22, 24, 16, '#728e84'],
    [-62, 87, 28, 22, 18, '#83a492'], [64, 88, 27, 26, 17, '#87a397'],
    [-89, 148, 31, 26, 15, '#6e9999'], [86, 163, 30, 26, 23, '#709a9a'], [17, 178, 16, 8, 7, '#83a799']
  ]) {
    const geometry = new T.SphereGeometry(1, 35, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const points = geometry.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const px = points.getX(i), py = points.getY(i), pz = points.getZ(i);
      points.setXYZ(i, px * w, py * h * (1 + .20 * Math.sin(px * 6 + pz * 2)), pz * d);
    }
    geometry.computeVertexNormals();
    const hill = new T.Mesh(geometry, surface(color));
    hill.position.set(x, -.35, z);
    scene.add(hill);
  }
}

function weather(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  for (const [x, y, size] of [[52, 74, 41], [95, 55, 52], [129, 49, 50], [177, 61, 48], [210, 77, 35], [121, 77, 53]]) {
    const blur = ctx.createRadialGradient(x, y, 3, x, y, size);
    blur.addColorStop(0, '#fff3dcaf');
    blur.addColorStop(1, '#fff3dc00');
    ctx.fillStyle = blur;
    ctx.fillRect(0, 0, 256, 128);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const clouds = new T.SpriteMaterial({ map: texture, opacity: .67, depthWrite: false, fog: false, toneMapped: false });
  const group = new T.Group();
  for (let i = 0; i < 12; i++) {
    const cloud = new T.Sprite(clouds);
    const a = i * Math.PI / 6;
    const distance = 68 + i % 3 * 10;
    cloud.position.set(Math.sin(a) * distance, 24 + i % 4 * 5, 18 + Math.cos(a) * distance);
    cloud.scale.set(27 + i % 3 * 11, 10 + i % 3 * 2, 1);
    group.add(cloud);
  }
  scene.add(group);
  return clouds;
}

export function makeCity(scene) {
  const city = new T.Group();
  buildStreet(city, { game: true });
  batchStaticScene(city);
  scene.add(city);
  const sea = terrain(scene);
  ridges(scene);
  const clouds = weather(scene);
  const hills = new T.Group();
  hills.userData.batch = true;
  landscape(hills);
  batchStaticScene(hills);
  scene.add(hills);
  const moored = rideModel('boat');
  moored.position.set(5.2, .11, 108.4);
  moored.rotation.y = -.27;
  scene.add(moored);
  for (const [x, z] of [[-18, 133], [19, 137]]) {
    const buoy = new T.Group();
    rounded(buoy, '#b96d68', x, .05, z, .38, .30, .38);
    const flag = part(buoy, tubeGeo, '#d5c296', x, .52, z, .035, .76, .035);
    flag.rotation.z = -.05;
    cube(buoy, '#e4b66b', x + .20, .84, z, .36, .23, .035);
    scene.add(buoy);
  }
  const markers = [];
  for (const place of places) {
    const y = height(place.x, place.z);
    const label = board(place.name, place.color);
    label.position.set(place.x, y + 2.32, place.z);
    scene.add(label);
    const halo = new T.Mesh(ringGeo, new T.MeshBasicMaterial({
      color: place.color, opacity: 0.7, transparent: true, depthWrite: false, side: T.DoubleSide
    }));
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(place.x, y + 0.06, place.z);
    scene.add(halo);
    markers.push({ label, halo, place });
  }
  return { sea, markers, clouds, moored };
}

const torsoGeo = new T.LatheGeometry([
  [0, -0.35], [.13, -.34], [.225, -.28], [.232, -.12], [.235, .01],
  [.266, .12], [.258, .24], [.19, .31], [.115, .34], [0, .34]
].map(([x, y]) => new T.Vector2(x, y)), 18);
const faceGeo = new T.LatheGeometry([
  [0, -.23], [.091, -.216], [.155, -.175], [.193, -.115], [.221, -.02],
  [.219, .09], [.194, .17], [.149, .23], [.076, .268], [0, .273]
].map(([x, y]) => new T.Vector2(x, y)), 20);
const hairGeo = new T.SphereGeometry(1, 15, 11, 0, Math.PI * 2, 0, Math.PI * .59);
const palette = ['#473531', '#59443a', '#352b2b', '#76513d'];

function mergeRigidParts(group) {
  const groups = new Map();
  for (const mesh of group.children.filter((entry) => entry.isMesh)) {
    if (!groups.has(mesh.material)) groups.set(mesh.material, []);
    groups.get(mesh.material).push(mesh);
  }
  for (const [material, meshes] of groups) {
    if (meshes.length < 2) continue;
    const pieces = meshes.map((mesh) => {
      mesh.updateMatrix();
      return mesh.geometry.toNonIndexed().applyMatrix4(mesh.matrix);
    });
    const geometry = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    if (!geometry) continue;
    const merged = new T.Mesh(geometry, material);
    merged.userData.actorGeometry = true;
    group.add(merged);
    for (const mesh of meshes) mesh.removeFromParent();
  }
}

function head(body, skin, hair) {
  part(body, faceGeo, skin, 0, 1.60, 0, 1, 1, .88);
  rounded(body, skin, 0, 1.36, 0, .084, .14, .095);
  part(body, hairGeo, hair, 0, 1.686, -.031, .231, .217, .218).rotation.x = -.28;
  rounded(body, hair, -.141, 1.73, .124, .111, .102, .133).rotation.z = -.61;
  rounded(body, hair, -.028, 1.79, .153, .155, .075, .104).rotation.z = .35;
  rounded(body, hair, .104, 1.794, .119, .116, .071, .106).rotation.z = .52;
  for (const sign of [-1, 1]) {
    rounded(body, skin, sign * .215, 1.583, -.006, .055, .076, .038);
    rounded(body, '#bb796a', sign * .242, 1.583, .017, .022, .046, .016);
    rounded(body, hair, sign * .084, 1.676, .175, .044, .012, .019).rotation.z = sign * -.13;
    rounded(body, '#fff2df', sign * .081, 1.626, .177, .044, .030, .026);
    rounded(body, '#534744', sign * .080, 1.625, .198, .023, .027, .012);
    rounded(body, '#fff9ed', sign * .080 - .006, 1.637, .208, .006, .007, .004);
    rounded(body, '#d59280', sign * .133, 1.557, .160, .043, .017, .013);
  }
  rounded(body, skin, 0, 1.576, .185, .037, .049, .046);
  rounded(body, '#a86560', 0, 1.514, .164, .055, .014, .013);
  rounded(body, '#eab09a', 0, 1.506, .164, .037, .009, .014);
}

function clothesFor(body, color) {
  const coat = new T.Group();
  body.add(coat);
  part(coat, torsoGeo, color, 0, 1.022, 0, 1, 1, .75);
  const seam = new T.Color(color).multiplyScalar(.70).getHexString();
  const fold = new T.Color(color).lerp(new T.Color('#f3d2ac'), .34).getHexString();
  rounded(coat, '#' + seam, 0, .988, .173, .012, .258, .012);
  for (const sign of [-1, 1]) {
    rounded(coat, '#' + fold, sign * .046, 1.287, .105, .058, .033, .088).rotation.z = sign * .33;
    rounded(coat, '#' + seam, sign * .121, .963, .153, .064, .012, .023).rotation.z = sign * .29;
  }
  rounded(coat, '#eed7aa', 0, 1.115, .181, .015, .025, .013);
  return coat;
}

function profile(points) {
  return new T.LatheGeometry(points.map(([radius, y]) => new T.Vector2(radius, y)), 14);
}
const thigh = profile([[0,-.46],[.067,-.44],[.076,-.36],[.082,-.25],[.102,-.09],[.10,.026],[0,.065]]);
const shin = profile([[0,-.402],[.072,-.39],[.067,-.29],[.078,-.16],[.077,-.04],[.069,.04],[0,.06]]);
const sleeve = profile([[0,-.32],[.063,-.29],[.068,-.17],[.081,-.04],[.072,.02],[0,.072]]);
const cuff = profile([[0,-.27],[.052,-.26],[.053,-.22],[.067,-.13],[.062,.015],[0,.06]]);

export function makeActor(scene, color, skin, name, style = 0) {
  const root = new T.Group();
  const body = new T.Group();
  const shadow = new T.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .025;
  shadow.scale.set(.41, .31, 1);
  root.add(body, shadow);
  const torso = clothesFor(body, color);
  const skull = new T.Group();
  head(skull, skin, palette[style % palette.length]);
  skull.scale.set(.60,.68,.68);
  skull.position.y = .57;
  body.add(skull);
  torso.position.y = .12;
  torso.scale.set(.87, 1, .92);
  rounded(torso, color, 0, 1.22, -.135, .205, .135, .089);
  rounded(torso, '#272f39', 0, .747, 0, .201, .076, .158);
  const limbs = [];
  for (const side of [-1, 1]) {
    const leg = new T.Group();
    leg.position.set(side * .096, .886, 0);
    const knee = new T.Group();
    knee.position.y = -.39;
    part(leg, thigh, '#384458', 0, 0, 0, 1, 1, 1);
    part(knee, shin, '#384458', 0, 0, 0, 1, 1, 1);
    rounded(knee, '#e9d5ac', 0, -.430, .051, .085, .036, .142);
    rounded(knee, '#a26a55', 0, -.389, .043, .082, .066, .135);
    leg.add(knee);
    const arm = new T.Group();
    arm.position.set(side * .195, 1.355, 0);
    const elbow = new T.Group();
    elbow.position.set(side * .027, -.269, 0);
    part(arm, sleeve, color, 0, 0, 0, 1, 1, 1).rotation.z = side * .11;
    part(elbow, cuff, color, 0, 0, 0, 1, 1, 1);
    rounded(elbow, skin, side * .012, -.31, .013, .046, .088, .054);
    arm.add(elbow);
    body.add(leg, arm);
    limbs.push({ leg, knee, arm, elbow, side });
  }
  for (const group of [body, skull, torso, ...limbs.flatMap(({ leg, knee, arm, elbow }) => [leg, knee, arm, elbow])]) mergeRigidParts(group);
  const badge = name ? board(name, color, 2.65) : null;
  if (badge) {
    badge.position.y = 2.13;
    root.add(badge);
  }
  root.traverse(mesh => { if(mesh.isMesh && mesh !== shadow) mesh.receiveShadow = true; });
  scene.add(root);
  return { root, body, torso, limbs, badge, phase: 0, vehicle: '', ride: null, shadow };
}

function rideModel(kind) {
  const group = new T.Group();
  if (kind === 'boat') {
    rounded(group, '#327987', 0, 0.27, 0, 0.89, 0.39, 1.76);
    rounded(group, '#e3c18f', 0, 0.47, 0, 0.74, 0.10, 1.38);
    cube(group, '#8d604f', 0, 0.59, -0.35, 1.3, 0.13, 0.26);
    cube(group, '#edd5a5', 0, 0.66, 0.64, 0.68, 0.27, 0.42);
  } else {
    for (const z of [-0.61, 0.64]) {
      const wheel = part(group, wheelGeo, '#333e46', 0, 0.30, z, 1, 1, 1);
      wheel.rotation.y = Math.PI / 2;
    }
    rounded(group, '#bd6263', 0, 0.53, 0, 0.28, 0.27, 0.61);
    rounded(group, '#3f454d', 0, 0.74, -0.20, 0.25, 0.09, 0.42);
    part(group, tubeGeo, '#636f6f', 0, 0.63, 0.58, 0.055, 0.69, 0.055).rotation.x = -0.24;
    cube(group, '#4b5357', 0, 0.93, 0.52, 0.61, 0.058, 0.08);
    rounded(group, '#f8db9b', 0, 0.78, 0.64, 0.17, 0.14, 0.09);
  }
  return group;
}

function fishingProp() {
  const group = new T.Group();
  const pole = part(group, tubeGeo, '#b8875c', .13, .53, .64, .025, 1.37, .025);
  pole.rotation.x = 1.13;
  const line = part(group, tubeGeo, '#e9d7b4', .13, .31, 1.23, .006, .52, .006);
  line.rotation.x = .05;
  rounded(group, '#ce6859', .13, .063, 1.23, .064, .052, .064);
  return group;
}

export function animateActor(actor, state, dt, time, snap = false) {
  const { root, body, torso, limbs } = actor;
  const blend = snap ? 1 : 1 - Math.exp(-dt * 18);
  root.position.x += (state.x - root.position.x) * blend;
  root.position.z += (state.z - root.position.z) * blend;
  const y = state.vehicle === 'boat' ? Math.sin(time * 2.1 + state.z) * 0.045 : height(root.position.x, root.position.z);
  root.position.y += (y - root.position.y) * blend;
  root.rotation.y += Math.atan2(Math.sin(state.a - root.rotation.y), Math.cos(state.a - root.rotation.y)) * blend;
  if (actor.vehicle !== state.vehicle) {
    actor.ride?.removeFromParent();
    actor.vehicle = state.vehicle || '';
    actor.ride = actor.vehicle ? rideModel(actor.vehicle) : null;
    if (actor.ride) root.add(actor.ride);
  }
  const activity = state.task?.id || '';
  if (actor.activity !== activity) {
    actor.prop?.removeFromParent();
    actor.activity = activity;
    actor.prop = activity === 'fish' ? fishingProp() : null;
    if (actor.prop) root.add(actor.prop);
  }
  if (actor.prop) actor.prop.rotation.x = Math.sin(time * 2.8) * .055;
  actor.phase += dt * (4.5 + Math.min(9, state.pace * 1.65));
  const walking = state.vehicle ? 0 : Math.min(1, state.pace / 3);
  const gait = Math.sin(actor.phase) * walking;
  for (const { leg, knee, arm, elbow, side } of limbs) {
    leg.rotation.x += ((state.vehicle ? -0.77 : gait * 0.62 * side) - leg.rotation.x) * blend;
    knee.rotation.x += ((state.vehicle ? 1.29 : Math.max(0, -gait * side) * .64) - knee.rotation.x) * blend;
    arm.rotation.x += ((state.vehicle || activity === 'fish' ? -0.8 : -gait * .48 * side) - arm.rotation.x) * blend;
    elbow.rotation.x += ((state.vehicle ? -.28 : -.12 - Math.max(0, gait * side) * .19) - elbow.rotation.x) * blend;
    arm.rotation.z = side * .105;
  }
  body.position.y = (state.vehicle === 'bike' ? 0.29 : state.vehicle === 'boat' ? 0.34 : 0) + Math.abs(gait) * 0.052;
  body.position.z = state.vehicle === 'bike' ? -0.12 : 0;
  if (activity === 'dive') {
    body.position.y -= 1.15 + Math.sin(time * 3.2) * .16;
    body.position.z = 1.13;
  }
  torso.rotation.z = gait * 0.045;
  actor.shadow.rotation.order = 'YXZ';
  actor.shadow.rotation.y = -root.rotation.y;
  actor.shadow.position.x = -.44 * Math.sin(root.rotation.y);
  actor.shadow.position.z = -.44 * Math.cos(root.rotation.y);
  actor.shadow.scale.set(.23,.66,1);
  actor.shadow.visible = state.vehicle !== 'boat';
}

export function discardActor(actor) {
  actor.root.removeFromParent();
  actor.root.traverse((mesh) => {
    if (mesh.userData.actorGeometry) mesh.geometry.dispose();
  });
  if (actor.badge) {
    actor.badge.material.map.dispose();
    actor.badge.material.dispose();
  }
}
