/* scene3d.js - one small neutral scene (person at a desk with a phone, lamp, window, shelf, plant) built from boxes and
   cylinders, shared by looks A and C. Standard code: no story names. update(t) animates a camera dolly and the person. */
import * as THREE from "three";

const lam = (hex) => new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
const bas = (hex) => new THREE.MeshBasicMaterial({ color: hex });
function box(w, h, d, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (parent) parent.add(m);
  return m;
}
function cyl(rt, rb, h, mat, x, y, z, parent, seg = 8) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  if (parent) parent.add(m);
  return m;
}

export function buildScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x29366f);
  const camera = new THREE.PerspectiveCamera(44, 1080 / 1920, 0.1, 40);

  /* room */
  const floor = box(10, 0.1, 10, lam(0x8a5a3c), 0, -0.05, 0, scene);
  box(10, 6, 0.1, lam(0xe8d8b8), 0, 3, -2.5, scene);              // back wall
  box(0.1, 6, 10, lam(0xd9c7a2), -2.2, 3, 0, scene);              // left wall
  box(0.1, 6, 10, lam(0xd9c7a2), 2.2, 3, 0, scene);               // right wall
  box(10, 0.12, 0.06, lam(0x4a2f2a), 0, 0.06, -2.44, scene);      // skirting
  box(1.6, 0.02, 1.8, lam(0xb13e53), 0, 0.01, 1.3, scene);         // rug

  /* window on the back wall, with a lit pane and a frame */
  const win = new THREE.Group(); win.position.set(0.85, 2.35, -2.43); scene.add(win);
  box(0.95, 1.25, 0.02, bas(0x73b9f6), 0, 0, 0, win);
  box(0.95, 0.05, 0.05, lam(0xf4f4f4), 0, 0.65, 0.02, win); box(0.95, 0.05, 0.05, lam(0xf4f4f4), 0, -0.65, 0.02, win);
  box(0.05, 1.3, 0.05, lam(0xf4f4f4), -0.5, 0, 0.02, win); box(0.05, 1.3, 0.05, lam(0xf4f4f4), 0.5, 0, 0.02, win);
  box(0.05, 1.25, 0.04, lam(0xf4f4f4), 0, 0, 0.02, win); box(0.95, 0.05, 0.04, lam(0xf4f4f4), 0, 0.05, 0.02, win);
  box(1.1, 0.06, 0.18, lam(0xf4f4f4), 0, -0.7, 0.08, win);
  /* something far away seen through the window: gives parallax against the wall */
  const far = new THREE.Group(); far.position.set(0.85, 2.35, -4.5); scene.add(far);
  box(2.4, 1.6, 0.05, bas(0x73b9f6), 0, 0, -0.2, far);
  [[-0.5, -0.45, 0.3, 0.7], [-0.1, -0.5, 0.35, 0.9], [0.35, -0.4, 0.3, 0.6], [0.7, -0.5, 0.25, 0.8]].forEach(([x, y, w, h]) =>
    box(w, h, 0.1, bas(0x566c86), x, y + h / 2 - 0.2, 0, far));

  /* shelf with objects */
  const shelf = new THREE.Group(); shelf.position.set(-0.95, 2.1, -2.35); scene.add(shelf);
  box(1.1, 0.05, 0.28, lam(0x8a5a3c), 0, 0, 0, shelf);
  box(0.06, 0.18, 0.2, lam(0xb13e53), -0.4, 0.115, 0, shelf);
  box(0.06, 0.22, 0.2, lam(0x38b764), -0.33, 0.135, 0, shelf);
  box(0.06, 0.16, 0.2, lam(0xffcd75), -0.26, 0.105, 0, shelf);
  cyl(0.06, 0.05, 0.1, lam(0xf4f4f4), 0.1, 0.075, 0.02, shelf, 10);
  cyl(0.07, 0.05, 0.1, lam(0xef7d57), 0.4, 0.075, 0, shelf, 8);
  const sp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), lam(0x38b764)); sp.position.set(0.4, 0.19, 0); shelf.add(sp);
  box(0.28, 0.22, 0.03, lam(0x3b5dc9), 0.1, 0.55, -0.1, shelf);   // small framed picture above

  /* desk, chair */
  const desk = new THREE.Group(); scene.add(desk);
  box(1.85, 0.07, 0.85, lam(0xc58a5b), 0, 0.78, 0.45, desk);
  [[-0.85, 0.08], [0.85, 0.08], [-0.85, 0.82], [0.85, 0.82]].forEach(([x, z]) => box(0.07, 0.75, 0.07, lam(0x6b3a2e), x, 0.375, z, desk));
  box(1.7, 0.2, 0.03, lam(0x6b3a2e), 0, 0.64, 0.08, desk);        // modesty panel
  box(0.5, 0.06, 0.45, lam(0x333c57), 0, 0.5, -0.35, scene);      // chair seat
  box(0.5, 0.55, 0.06, lam(0x333c57), 0, 0.85, -0.58, scene);     // chair back

  /* lamp (warm point light) */
  const lamp = new THREE.Group(); lamp.position.set(-0.65, 0.815, 0.4); scene.add(lamp);
  cyl(0.11, 0.13, 0.04, lam(0x1a1c2c), 0, 0.02, 0, lamp, 10);
  cyl(0.015, 0.015, 0.5, lam(0x566c86), 0, 0.28, 0, lamp, 6);
  const arm = box(0.22, 0.015, 0.015, lam(0x566c86), 0.08, 0.53, 0, lamp); arm.rotation.z = 0.25;
  const shade = cyl(0.03, 0.13, 0.15, lam(0xef7d57), 0.2, 0.55, 0, lamp, 10);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), bas(0xffe9a8)); bulb.position.set(0.2, 0.5, 0); lamp.add(bulb);
  const lampLight = new THREE.PointLight(0xffc880, 3.2, 0, 2); lampLight.position.set(0.2, 0.45, 0.05); lamp.add(lampLight);

  /* mug and notebook on the desk */
  cyl(0.05, 0.045, 0.09, lam(0xf4f4f4), 0.6, 0.865, 0.55, scene, 10);
  box(0.28, 0.02, 0.2, lam(0x38b764), 0.45, 0.825, 0.25, scene);

  /* foreground plant in a pot, near the lens and partly out of frame: strong depth cue */
  const plant = new THREE.Group(); plant.position.set(-0.5, 0, 2.9); plant.scale.setScalar(1.3); scene.add(plant);
  cyl(0.2, 0.15, 0.32, lam(0xb13e53), 0, 0.16, 0, plant, 8);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, leaf = box(0.07, 0.6, 0.02, lam(i % 2 ? 0x38b764 : 0x1e6b4a), Math.cos(a) * 0.12, 0.62, Math.sin(a) * 0.12, plant);
    leaf.rotation.z = -Math.cos(a) * 0.5; leaf.rotation.x = Math.sin(a) * 0.5; leaf.rotation.y = a;
  }

  /* the person */
  const person = new THREE.Group(); person.position.set(0, 0, -0.1); scene.add(person);
  const skin = lam(0xf2b995), shirt = lam(0x3b5dc9), hairM = lam(0x4a2f2a), dark = bas(0x1a1c2c);
  box(0.28, 0.2, 0.2, lam(0x333c57), 0.12, 0.62, 0.1, person); box(0.28, 0.2, 0.2, lam(0x333c57), -0.12, 0.62, 0.1, person); // thighs
  const torso = box(0.5, 0.62, 0.28, shirt, 0, 1.12, 0, person);
  box(0.12, 0.08, 0.12, skin, 0, 1.47, 0, person);                // neck
  const head = new THREE.Group(); head.position.set(0, 1.72, 0); person.add(head);
  box(0.3, 0.34, 0.3, skin, 0, 0, 0, head);
  box(0.33, 0.1, 0.33, hairM, 0, 0.2, -0.01, head); box(0.33, 0.3, 0.1, hairM, 0, 0.05, -0.15, head);
  const eyeL = box(0.05, 0.06, 0.02, dark, -0.075, 0.03, 0.152, head), eyeR = box(0.05, 0.06, 0.02, dark, 0.075, 0.03, 0.152, head);
  const mouth = box(0.09, 0.025, 0.02, lam(0xb13e53), 0, -0.09, 0.152, head);
  box(0.04, 0.05, 0.03, lam(0xc9826b), 0, -0.02, 0.16, head);    // nose
  /* left arm resting on the desk */
  box(0.12, 0.32, 0.12, shirt, -0.31, 1.2, 0.04, person);
  const lf = box(0.1, 0.1, 0.4, skin, -0.31, 0.88, 0.3, person); void lf;
  /* right arm bent up, holding the phone */
  const shR = new THREE.Group(); shR.position.set(0.31, 1.33, 0.02); person.add(shR);
  box(0.12, 0.32, 0.12, shirt, 0, -0.14, 0, shR);
  const elbow = new THREE.Group(); elbow.position.set(0, -0.3, 0); shR.add(elbow);
  box(0.1, 0.34, 0.1, skin, 0, 0.15, 0, elbow);
  const phone = new THREE.Group(); phone.position.set(0, 0.34, 0.03); elbow.add(phone);
  box(0.11, 0.2, 0.015, lam(0x1a1c2c), 0, 0, 0, phone);
  const screen = box(0.095, 0.17, 0.005, bas(0x73eff7), 0, 0, 0.011, phone);
  const screenLight = new THREE.PointLight(0x73eff7, 0.35, 1.5, 2); screenLight.position.set(0, 0, 0.12); phone.add(screenLight);

  /* lights */
  scene.add(new THREE.HemisphereLight(0xdde8ff, 0xb8a58a, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.6); sun.position.set(2.5, 3, 1.5); scene.add(sun);

  function update(t) {
    /* camera: slow lateral dolly plus a small push-in, over about 4 s */
    const k = Math.min(Math.max(t / 4, 0), 1);
    const cx = -0.3 + 0.6 * k;
    camera.position.set(cx, 1.7, 4.3 - 0.3 * k);
    camera.lookAt(cx * 0.25, 1.3, 0);
    /* person: breathing, head tipping to the phone, blink, a small smile, thumb tap */
    torso.scale.y = 1 + Math.sin(t * 2.2) * 0.012;
    head.position.y = 1.72 + Math.sin(t * 2.2) * 0.006;
    head.rotation.x = 0.12 + 0.05 * Math.sin(t * 1.1);
    head.rotation.y = 0.1 * Math.sin(t * 0.8);
    const blink = (t % 2.6) > 2.5 ? 0.15 : 1;
    eyeL.scale.y = eyeR.scale.y = blink;
    mouth.scale.x = 1 + 0.5 * Math.max(0, Math.sin(t * 1.3)); mouth.position.y = -0.09 + 0.01 * Math.max(0, Math.sin(t * 1.3));
    shR.rotation.x = 0.1; elbow.rotation.x = 1.25 + 0.04 * Math.sin(t * 3.0);
    phone.rotation.x = -1.75 + 0.06 * Math.sin(t * 3.0);
    screen.material.color.setHex(Math.sin(t * 6) > 0 ? 0x73eff7 : 0xa7f0f0);
    lampLight.intensity = 3.2 + 0.1 * Math.sin(t * 9);
  }
  update(0);
  return { scene, camera, update };
}
