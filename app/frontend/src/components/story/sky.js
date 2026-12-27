import * as THREE from "three";
import { ball, group, mesh, tube } from "./shapes";

function star(parent, radius, points = 5) {
  const shape = new THREE.Shape();
  const coords = Array.from({ length: points * 2 }, (_, i) => {
    const angle = i * Math.PI / points;
    const r = i % 2 ? 0.46 : 1.15;
    return new THREE.Vector2(-Math.sin(angle) * r, Math.cos(angle) * r);
  });
  for (let i = 0; i < coords.length; i++) {
    const a = coords[i], b = coords[(i + 1) % coords.length];
    const start = a.clone().lerp(b, 0.21);
    const end = a.clone().lerp(b, 0.79);
    const next = b.clone().lerp(coords[(i + 2) % coords.length], 0.21);
    if (!i) shape.moveTo(start.x, start.y);
    shape.lineTo(end.x, end.y);
    shape.quadraticCurveTo(b.x, b.y, next.x, next.y);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14, bevelThickness: 0.18, bevelSize: 0.12, bevelSegments: 5, curveSegments: 5
  });
  const object = mesh(parent, geo, 0xffc514);
  object.scale.setScalar(radius);
  object.rotation.y = -0.4;
  object.rotation.x = 0.18;
  return object;
}

function note(parent, color, double) {
  const tail = double ? [[0.44, 0.68, 0], [0.44, 0.1, 0]] : [[0.21, 0.55, 0], [0.31, 0.39, 0]];
  tube(parent, color, 0.071, [[0, 0, 0], [0, 0.55, 0], [0.038, 0.61, 0], ...tail]);
  ball(parent, color, -0.094, 0, 0, 0.174, 0.129, 0.112).rotation.z = 0.34;
  if (double) ball(parent, color, 0.35, 0.1, 0, 0.17, 0.126, 0.11).rotation.z = 0.34;
  else ball(parent, color, 0.31, 0.39, 0, 0.071);
}

function cloud(parent, x, y, z, scale) {
  const puff = group(parent, x, y, z);
  puff.scale.setScalar(scale);
  ball(puff, 0xfffaff, -0.43, 0, 0, 0.42, 0.32, 0.37);
  ball(puff, 0xffffff, 0, 0.14, 0, 0.51);
  ball(puff, 0xfffeff, 0.49, 0, 0, 0.39, 0.31, 0.37);
  ball(puff, 0xffffff, 0.12, -0.04, 0.31, 0.5, 0.31, 0.32);
  return puff;
}

export function makeSky(parent) {
  const rainbow = group(parent, 1.95, -0.89, -2.1);
  rainbow.rotation.y = -0.29;
  [0xff626d, 0xff9e21, 0xffda3d, 0x48dbac, 0x31bcff, 0x9671ff].forEach((color, i) => {
    mesh(rainbow, new THREE.TorusGeometry(1.55 - i * 0.134, 0.081, 16, 64, Math.PI), color);
  });
  const clouds = [cloud(parent, 3.35, -0.985, -1.7, 0.96), cloud(parent, -3.06, -1.115, -0.91, 1.1)];
  const notes = [group(parent, -2.98, 0.49, 0), group(parent, 2.56, 1.63, 0)];
  note(notes[0], 0x1686fa, true);
  note(notes[1], 0xff5b74, false);
  notes[0].rotation.z = -0.27;
  notes[1].rotation.z = -0.31;
  const stars = [
    [-2.4, 2.26, 0.32], [2.15, -0.67, 0.347], [-2.13, -0.51, 0.235],
    [3.67, 0.96, 0.18], [-3.58, 1.71, 0.118], [1.96, 2.69, 0.116],
    [-1.72, -1.31, 0.1], [3.95, -0.22, 0.092], [-3.66, 0.08, 0.15]
  ].map(([x, y, size], i) => {
    const object = star(parent, size, size < 0.155 ? 4 : 5);
    object.position.set(x, y, 0.8);
    object.rotation.z = i % 2 ? -0.28 : 0.33;
    return object;
  });
  const floating = [...notes, ...stars, ...clouds].map(object => ({ object, y: object.position.y, angle: object.rotation.z }));
  // Tiny flecks of light rise from the pages on both sides of the narrator.
  const sparks = Array.from({ length: 14 }, (_, i) => {
    const fleck = ball(parent, 0xfff8c3, 0, 0, 1.65, 0.03);
    fleck.material.emissive.set(0xffe184);
    fleck.position.x = (i % 2 ? -1 : 1) * (1.4 + (i * 0.79) % 1.92);
    return fleck;
  });
  return function animateSky(time) {
    sparks.forEach((spark, i) => {
      const t = (time * 0.24 + i / sparks.length) % 1;
      spark.position.y = -1.97 + t * 3.16;
      const size = Math.sin(Math.PI * t) * (0.025 + 0.011 * Math.cos(t * 20));
      spark.scale.set(size, size * 1.48, size);
    });
    floating.forEach(({ object, y, angle }, i) => {
      object.position.y = y + Math.sin(time * 1.52 + i * 2.15) * 0.1;
      object.rotation.z = angle + Math.sin(time * 1.16 + i) * 0.135;
    });
    stars.forEach((object, i) => {
      object.rotation.y = -0.21 + 0.54 * Math.sin(time * 1.18 + i);
    });
  };
}
