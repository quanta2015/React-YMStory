import * as THREE from "three";
import { ball, group, mesh, tube, cylinder, decal } from "./shapes";

const skin = 0xffd5b5;
const purple = 0xbca4ff;
const violet = 0x854bcc;
const gold = 0xffad13;
const ink = 0x220f2b;

function faceMap() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffdcbb";
  ctx.fillRect(0, 0, 1024, 512);
  // The front of the sphere is at one quarter of the equirectangular map.
  for (const x of [145, 367]) {
    ctx.save();
    ctx.translate(x, 289);
    ctx.scale(1, 0.74);
    const blush = ctx.createRadialGradient(0, 0, 10, 0, 0, 48);
    blush.addColorStop(0, "#ff8583");
    blush.addColorStop(0.55, "#ff9390");
    blush.addColorStop(1, "rgba(255,150,143,0)");
    ctx.fillStyle = blush;
    ctx.fillRect(-50, -50, 100, 100);
    ctx.restore();
  }
  // Shade the skin near the hood and just under the curled fringe.
  const edge = ctx.createRadialGradient(256, 263, 139, 256, 265, 216);
  edge.addColorStop(0, "#db775100");
  edge.addColorStop(1, "#d5684175");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, 512, 512);
  const shadow = ctx.createRadialGradient(258, 132, 44, 258, 132, 85);
  shadow.addColorStop(0, "#c2594e84");
  shadow.addColorStop(1, "#c2594e00");
  ctx.fillStyle = shadow;
  ctx.fillRect(165, 43, 190, 190);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function makeHead(parent) {
  const head = group(parent, 0, 1, 0);
  // Five cloud lobes, a plum lining, and the orange band of the original hood.
  for (const side of [-1, 1]) {
    ball(head, purple, side * 1.37, 0.13, -0.17, 0.67, 0.72, 0.75);
    ball(head, purple, side * 1.07, 1.04, -0.17, 0.75, 0.73, 0.75);
  }
  ball(head, purple, 0, 1.27, -0.24, 0.91, 0.86, 0.86);
  ball(head, 0x9d418a, 0, 0.225, 0.44, 1.625, 1.477, 0.96);
  ball(head, 0xff9915, 0, 0.163, 0.635, 1.547, 1.443, 1.025);
  const features = group(head, 0, 0, 0.489);
  const face = ball(features, 0xffffff, 0, -0.06, 0.46, 1.415, 1.209, 1.07);
  face.material.map = faceMap();

  // Glossy highlights on the scalloped cloud cap.
  for (const [x, y, z, angle] of [[-1.44, 1.449, 0.347, 0.72], [-0.295, 1.93, 0.179, 0.24]]) {
    const gloss = ball(head, 0xfffaff, x, y, z, 0.184, 0.056, 0.04);
    gloss.rotation.set(-0.87, -0.5, angle);
  }
  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = group(features, side * 0.63, -0.015, 1.415);
    eye.rotation.y = side * 0.36;
    eyes.push(eye);
    const pupil = ball(eye, ink, 0, 0, 0, 0.276, 0.343, 0.105);
    pupil.material.shininess = 60;
    ball(eye, 0x784046, 0, -0.13, 0.02, 0.198, 0.171, 0.071);
    ball(eye, 0xffffff, -0.067, 0.095, 0.098, 0.101);
    ball(eye, 0xffffff, 0.091, -0.092, 0.096, 0.043);
    ball(eye, 0xffffff, 0.014, -0.17, 0.092, 0.021);
    tube(eye, ink, 0.036, [[side * 0.16, 0.16, 0], [side * 0.27, 0.17, 0], [side * 0.336, 0.237, 0]]);
    const brow = tube(features, 0x914636, 0.036, [[side * 0.5, 0.41, 1.36], [side * 0.65, 0.49, 1.294], [side * 0.79, 0.456, 1.222]]);
    brow.position.z -= 0.04;
    ball(features, 0xfff0df, side * 0.823, -0.38, 1.278, 0.03);
    ball(features, 0xfff0df, side * 0.914, -0.36, 1.225, 0.022);
  }
  const smile = group(features, 0, -0.5, 1.494);
  smile.rotation.x = 0.35;
  const mouth = new THREE.Shape();
  mouth.moveTo(-0.318, 0.077);
  mouth.quadraticCurveTo(0, -0.01, 0.318, 0.077);
  mouth.bezierCurveTo(0.25, -0.37, -0.25, -0.37, -0.318, 0.077);
  mesh(smile, new THREE.ShapeGeometry(mouth), 0x8d2434);
  ball(smile, 0xff646f, 0, -0.148, 0.005, 0.178, 0.098, 0.018);

  // Rolled lilac forelock.
  const curl = [];
  for (let i = 0; i <= 55; i++) {
    const angle = 1.54 + i * 0.14;
    const radius = 0.52 - i * 0.009;
    curl.push([Math.cos(angle) * radius, 0.91 + Math.sin(angle) * radius, 1.19 + i * 0.005]);
  }
  curl.unshift([0.12, 1.47, 0.277], [0.148, 1.477, 0.79]);
  tube(features, purple, 0.171, curl, 88);
  ball(features, purple, ...curl.at(-1), 0.17);
  return { head, eyes, smile };
}

function makeMicrophone(parent) {
  const stand = group(parent, 1.173, -1.986, 0.58);
  cylinder(stand, 0xed8811, 0.265, 0.35, 0.095, 0, 0.046, 0);
  cylinder(stand, 0xffcc39, 0.128, 0.245, 0.094, 0, 0.126, 0);
  cylinder(stand, gold, 0.052, 0.057, 1.29, 0, 0.785, 0);
  cylinder(stand, 0xf58a19, 0.081, 0.081, 0.18, 0, 1.13, 0);
  const mic = group(stand, 0, 1.42, 0);
  mic.rotation.z = 0.318;
  mic.rotation.x = 1.162;
  cylinder(mic, gold, 0.18, 0.121, 1.24, 0, 0.33, 0);
  ball(mic, 0xf28513, 0, -0.29, 0, 0.121, 0.06, 0.12);
  const grille = group(mic, 0, 0.387, 0);
  cylinder(grille, 0x372a60, 0.192, 0.189, 0.102, 0, 0.52, 0);
  cylinder(grille, 0xffce36, 0.2, 0.205, 0.04, 0, 0.46, 0);
  ball(grille, 0x383357, 0, 0.8, 0, 0.327, 0.338, 0.327);
  for (let i = -4; i <= 4; i++) {
    const y = i * 0.065;
    const ring = new THREE.TorusGeometry(0.327 * Math.sqrt(1 - (y / 0.338) ** 2), i === 0 ? 0.024 : 0.009, 8, 36);
    mesh(grille, ring, i === 0 ? gold : 0x777094, 0, 0.8 + y, 0).rotation.x = Math.PI / 2;
  }
}

export function makeMascot(parent) {
  const figure = group(parent, 0, 0, 0);
  for (const side of [-1, 1]) {
    const foot = group(figure, side * 0.435, -1.81, 0.055);
    foot.rotation.y = side * 0.14;
    ball(foot, 0xc75991, 0, 0.37, 0, 0.404, 0.535, 0.425);
    ball(foot, 0xe07811, 0, -0.102, 0.07, 0.441, 0.145, 0.522);
    ball(foot, gold, 0, -0.032, 0.07, 0.44, 0.19, 0.525);
    tube(foot, 0xffd134, 0.048, [[-0.25, 0.248, 0.36], [-0.13, 0.27, 0.43], [0.01, 0.386, 0.438], [0.107, 0.27, 0.424], [0.26, 0.254, 0.35]]);
  }
  const tunic = ball(figure, purple, 0, -0.883, 0, 0.805, 0.846, 0.648);
  const points = tunic.geometry.attributes.position;
  const shade = [];
  for (let i = 0; i < points.count; i++) {
    const shadow = Math.max(points.getY(i), 0);
    shade.push(1 - 0.4 * shadow, 1 - 0.83 * shadow, 1 - 0.48 * shadow);
  }
  tunic.geometry.setAttribute("color", new THREE.Float32BufferAttribute(shade, 3));
  tunic.material.vertexColors = true;
  ball(figure, gold, 0, -0.31, 0.055, 0.606, 0.235, 0.562);
  decal(figure, 0, -0.913, 0.658, 0.54, 0.575, (ctx) => {
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.moveTo(64, 2);
    ctx.quadraticCurveTo(84, 18, 119, 19);
    ctx.lineTo(119, 65);
    ctx.quadraticCurveTo(118, 100, 64, 126);
    ctx.quadraticCurveTo(10, 100, 9, 65);
    ctx.lineTo(9, 19);
    ctx.quadraticCurveTo(44, 18, 64, 2);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.font = "bold 85px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("美", 64, 92);
  });
  const arm = group(figure, -0.593, -0.566, 0.031);
  ball(arm, purple, -0.266, -0.121, 0.169, 0.411, 0.297, 0.33).rotation.z = 0.41;
  ball(arm, violet, -0.57, 0.013, 0.316, 0.267, 0.235, 0.265);
  ball(arm, gold, -0.616, 0.052, 0.378, 0.284, 0.135, 0.277).rotation.z = 0.459;
  ball(arm, skin, -0.727, 0.291, 0.458, 0.237, 0.313, 0.228).rotation.z = 0.44;
  ball(arm, skin, -0.519, 0.218, 0.539, 0.122, 0.183, 0.131).rotation.z = -0.5;
  ball(figure, purple, 0.761, -0.689, 0.17, 0.294, 0.395, 0.31).rotation.z = 0.53;
  ball(figure, gold, 0.897, -0.828, 0.36, 0.227, 0.156, 0.209);
  ball(figure, skin, 1.095, -0.836, 0.563, 0.233, 0.216, 0.202);
  makeMicrophone(parent);
  return { ...makeHead(figure), arm };
}
