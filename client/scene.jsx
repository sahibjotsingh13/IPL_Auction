import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

const gold = 0xffbf45;
const dark = 0x14213a;
const material = (color, metalness = 0, roughness = .57) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
const glow = color => new THREE.MeshBasicMaterial({ color });
const mesh = (geometry, finish, parent, x = 0, y = 0, z = 0) => {
  const object = new THREE.Mesh(geometry, finish);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
};
const box = (x, y, z, finish, parent, px = 0, py = 0, pz = 0) => mesh(new THREE.BoxGeometry(x, y, z), finish, parent, px, py, pz);
const cylinder = (top, bottom, depth, finish, parent, height) => mesh(new THREE.CylinderGeometry(top, bottom, depth, 72), finish, parent, 0, height);
const lathe = (profile, finish, parent, depth = 1) => {
  const shape = mesh(new THREE.LatheGeometry(profile.map(point => new THREE.Vector2(...point)), 96), finish, parent);
  shape.scale.z = depth;
  return shape;
};

function stadium() {
  const model = new THREE.Group();
  const ground = material(0x254e45, .05);
  const darkTrim = material(0x141f34, .45);
  const metal = material(0x35465d, .42);
  const amber = glow(0xf6ab3a);
  const lights = glow(0xffe6b0);
  const painted = material(0xc8d4bd);
  const base = cylinder(7.25, 6.92, .78, darkTrim, model, -.53);
  base.scale.z = .73;
  lathe([[6.88,-.79],[7.04,-.79],[7.16,-.64],[7.16,-.58],[7.05,-.58],[6.88,-.79]], amber, model, .73);
  const field = cylinder(5.9, 5.9, .12, ground, model, -.08);
  field.scale.z = .73;
  for (let stripe = -5; stripe <= 5; stripe++) {
    const x = stripe * .9;
    box(.88, .015, 1.42 * Math.sqrt(5.72 ** 2 - (Math.abs(x) + .43) ** 2),
      material(stripe % 2 ? 0x28554b : 0x32715a), model, x, -.012);
  }
  const boundary = mesh(new THREE.TorusGeometry(5.56, .021, 6, 92), painted, model, 0, .014, 0);
  boundary.rotation.x = -Math.PI / 2;
  boundary.scale.y = .729;
  box(.85, .028, 3.9, material(0xb29369), model, 0, .011).rotation.y = -.24;
  const pitch = new THREE.Group();
  pitch.rotation.y = -.24;
  model.add(pitch);
  for (const end of [-1, 1]) {
    box(1.15, .013, .034, painted, pitch, 0, .033, end * 1.58);
    for (const x of [-.09, 0, .09]) box(.022, .22, .022, lights, pitch, x, .12, end * 1.7);
  }
  lathe([[5.88,-.12],[5.88,.07],[6.08,.18],[6.28,.52],[6.45,.66],[6.82,1.22],[7.12,1.26],[7.21,1.11],[7.21,-.26],[5.88,-.12]], metal, model, .73);
  lathe([[6.04,.16],[6.13,.16],[6.21,.29],[6.14,.29],[6.04,.16]], amber, model, .73);
  lathe([[7.01,1.13],[7.21,1.13],[7.21,1.18],[7.02,1.18],[7.01,1.13]], amber, model, .73);
  for (let row = 0; row < 6; row++) {
    const radius = 6.17 + .15 * row;
    const level = .29 + .15 * row;
    lathe([[radius-.06,level],[radius+.04,level],[radius+.04,level+.029],[radius-.06,level+.029],[radius-.06,level]], darkTrim, model, .73);
  }
  const dots = new THREE.InstancedMesh(new THREE.BoxGeometry(.045,.06,.04), material(0xffffff), 1020);
  const dummy = new THREE.Object3D();
  const colors = [0xfbeaab, 0x759ee5, 0xe17736, 0xaeb8d8, 0x48617f];
  const color = new THREE.Color();
  let index = 0;
  for (let row = 0; row < 6; row++) for (let seat = 0; seat < 170; seat++) {
    const angle = seat * Math.PI * 2 / 170 + row * .008;
    const radius = 6.17 + .15 * row;
    dummy.position.set(Math.cos(angle) * radius, .346 + row * .15, Math.sin(angle) * radius * .73);
    dummy.rotation.y = -angle;
    dummy.updateMatrix();
    dots.setMatrixAt(index, dummy.matrix);
    dots.setColorAt(index++, color.setHex(colors[(seat * 17 + row * 3 + Math.floor(seat / 11)) % colors.length]));
  }
  model.add(dots);
  for (const angle of [.49, 2.65, 3.65, 5.78]) {
    const tower = new THREE.Group();
    tower.position.set(Math.cos(angle) * 6.64, .95, Math.sin(angle) * 4.92);
    tower.rotation.y = -angle - Math.PI / 2;
    model.add(tower);
    for (const x of [-.16, .16]) box(.093, 3.04, .11, metal, tower, x, 1.5);
    for (let tier = 0; tier < 4; tier++) box(.39, .047, .07, metal, tower, 0, .46 + tier * .68).rotation.z = tier % 2 ? .61 : -.61;
    const board = new THREE.Group();
    board.position.y = 3.01;
    board.rotation.x = -.12;
    tower.add(board);
    box(1.33,.56,.18,darkTrim,board);
    for (let row = 0; row < 3; row++) for (let bulb = 0; bulb < 7; bulb++)
      box(.12,.11,.04,lights,board,-.53 + bulb*.176,.16 - row*.16,.105);
    const lamp = new THREE.PointLight(0xffe3ad, 15, 8);
    lamp.position.set(0, 2.8, 1);
    tower.add(lamp);
  }
  return model;
}

function trophy() {
  const model = new THREE.Group();
  const metal = material(gold, .68, .24);
  const bronze = material(0x8f4e1a, .62, .38);
  const trim = material(0xffdc77, .53, .28);
  const base = material(0x171b24, .45);
  cylinder(1.16, 1.31, .45, base, model, -.05);
  cylinder(1.06, 1.12, .09, trim, model, .22);
  lathe([[.78,.25],[.78,.34],[.65,.47],[.42,.56],[.34,.73],[.32,1.06],[.43,1.23],[.65,1.3],[.72,1.36],[.47,1.36]], bronze, model);
  lathe([[0,1.29],[.52,1.29],[.73,1.47],[.87,1.71],[1.03,2.08],[1.18,2.61],[1.28,3.14],[1.22,3.14],[1.1,2.61],[.95,2.09],[.79,1.75],[.56,1.51],[0,1.42]], metal, model);
  lathe([[1.19,3.08],[1.28,3.08],[1.31,3.14],[1.26,3.22],[1.19,3.19],[1.19,3.08]], trim, model);
  for (const sign of [-1, 1]) {
    const handle = new THREE.CatmullRomCurve3([[1.08,2.84],[1.54,3.05],[1.91,2.83],[1.8,2.18],[1.17,1.74],[.84,1.9]]
      .map(([x,y]) => new THREE.Vector3(x * sign, y, 0)));
    mesh(new THREE.TubeGeometry(handle, 40, .099, 12, false), trim, model);
  }
  const plate = box(.85,.3,.049,bronze,model,0,-.035,1.14);
  const type = document.createElement('canvas');
  type.width = 256;
  type.height = 80;
  const ink = type.getContext('2d');
  ink.fillStyle = '#f2cb6b'; ink.font = 'bold 54px sans-serif'; ink.textAlign = 'center'; ink.textBaseline = 'middle';
  ink.fillText('XI',128,40);
  const map = new THREE.CanvasTexture(type);
  mesh(new THREE.PlaneGeometry(.8,.25), new THREE.MeshBasicMaterial({ map, transparent:true }), plate, 0, 0, .027);
  return model;
}

export default function Scene({ kind = 'stadium' }) {
  const container = useRef(null);
  useEffect(() => {
    const host = container.current;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', { alpha:true, antialias:true, powerPreference:'low-power' });
    if (!context) return;
    const renderer = new THREE.WebGLRenderer({ canvas, context, alpha:true, antialias:true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.45));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.26;
    host.append(canvas);
    host.dataset.rendered = 'true';
    const scene = new THREE.Scene();
    const cup = kind === 'trophy';
    const model = cup ? trophy() : stadium();
    scene.add(model);
    scene.add(new THREE.HemisphereLight(0xd9e7ff, 0x846041, cup ? 3.2 : 2.15));
    const key = new THREE.DirectionalLight(0xffdda5, cup ? 4.6 : 3.35);
    key.position.set(-3,8,5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x76a7ff, cup ? 3.65 : 2.25);
    rim.position.set(0,4,-7);
    scene.add(rim);
    const camera = new THREE.PerspectiveCamera(cup ? 36 : 42, 1, .1, 110);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let visible = true, frame = 0, last = 0;
    function resize() {
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      camera.aspect = width / height;
      if (cup) camera.position.set(1.4,3.1,8.8 / Math.min(1, camera.aspect));
      else camera.position.set(5.8,8.9,18.3 / Math.min(1, camera.aspect));
      camera.lookAt(0,cup ? 1.55 : .52,0);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderer.render(scene,camera);
    }
    function animate(time) {
      frame = requestAnimationFrame(animate);
      if (!visible || document.hidden || motion.matches || time - last < 32) return;
      last = time;
      model.rotation.y = cup ? time * .00052 : -.28 + Math.sin(time * .00023) * .2;
      renderer.render(scene,camera);
    }
    model.rotation.y = cup ? .28 : -.28;
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    const intersection = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; });
    intersection.observe(host);
    resize();
    frame = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      intersection.disconnect();
      scene.traverse(object => {
        object.geometry?.dispose();
        object.material?.map?.dispose();
        object.material?.dispose();
      });
      renderer.dispose();
      canvas.remove();
      delete host.dataset.rendered;
    };
  }, [kind]);
  return <div className={'game-scene scene-' + kind} role="presentation" ref={container}/>;
}
