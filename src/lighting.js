import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

function mobileDetail(mesh) {
  return mesh.geometry.attributes.position.count > 150000;
}

function grain() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(512, 512);
  let seed = 753;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    const v = 218 + (seed >>> 27);
    pixels.data.set([v, v, v, 255], i);
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(4, 4);
  return map;
}

export function illuminate(scene, renderer, sun) {
  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, .05).texture;
  room.dispose();
  pmrem.dispose();
  const noise = grain();
  const seen = new Set();
  scene.traverse(mesh => {
    if (!mesh.isMesh || !mesh.material.isMeshStandardMaterial) return;
    const mat = mesh.material;
    if (seen.has(mat)) return;
    seen.add(mat);
    if (mat.transparent) {
      mat.roughness = .16;
      mat.envMapIntensity = 1.3;
    } else if (!mat.map) {
      mat.map = noise;
      if (!mobileDetail(mesh)) mat.bumpMap = noise;
      mat.bumpScale = .009;
      mat.roughness = .69;
    }
  });
  const dome = new T.Mesh(new T.SphereGeometry(144, 36, 20), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { daylight: {value: 1}, direction: {value: new T.Vector3()} },
    vertexShader: `varying vec3 v;
      void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 v;
      uniform float daylight;
      uniform vec3 direction;
      void main(){
        vec3 d=normalize(v);
        float h=pow(clamp(d.y,0.,1.),.48);
        vec3 noon=mix(vec3(.88,.91,.91),vec3(.08,.42,.79),h);
        vec3 night=mix(vec3(.22,.25,.36),vec3(.02,.045,.13),h);
        vec3 sky=mix(night,noon,daylight);
        float a=max(0.,dot(direction,d));
        sky+=vec3(1.,.68,.32)*(pow(a,14.)*.34+pow(a,800.)*.75)*daylight;
        sky+=vec3(.44,.15,.028)*pow(1.-h,3.)*sin(3.14159*daylight);
        gl_FragColor=vec4(sky,1.);
      }`
  }));
  dome.renderOrder = -10;
  scene.add(dome, sun.target);
  const lamps = [[11.2,6.8,-.2],[8.9,5.5,-18],[-.1,5,-22],[-3,3.8,1],[11,3,13]];
  const bulbs = lamps.map(([x,y,z]) => {
    const light = new T.PointLight(0xffb56d,0,13,2);
    light.position.set(x,y,z);
    scene.add(light);
    return light;
  });
  const focus = new T.Vector3(999,0,0);
  let previous = -1;
  return (camera, position, daylight, time) => {
    dome.position.copy(camera.position);
    dome.material.uniforms.daylight.value = daylight;
    scene.environmentIntensity = .09 + daylight * .33;
    for (const light of bulbs) light.intensity = 83 * (1-daylight);
    if (focus.distanceToSquared(position) > 36 || time - previous > 6 || previous < 0 || time < previous) {
      previous = time;
      focus.copy(position);
      sun.target.position.copy(focus);
      const angle = time * Math.PI / 360;
      const direction = dome.material.uniforms.direction.value;
      direction.set(Math.cos(angle)*.54, .82, .86).normalize();
      sun.position.copy(focus).addScaledVector(direction, 52);
      renderer.shadowMap.needsUpdate = true;
    }
  };
}
