import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ball, group, mesh, tube } from "./shapes";

function arc(x) {
  return 0.31 * Math.max(0, Math.sin(x * Math.PI * 0.289)) ** 0.75;
}

function pageTexture(side) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (side < 0) {
    ctx.translate(512, 0);
    ctx.scale(-1, 1);
  }
  const paper = ctx.createLinearGradient(0, 0, 512, 0);
  paper.addColorStop(0, "#e3af7a");
  paper.addColorStop(0.16, "#fff1ce");
  paper.addColorStop(0.62, "#fffdf1");
  paper.addColorStop(1, "#ffefca");
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = "#ffcf7e";
  ctx.lineWidth = 3;
  ctx.strokeRect(29, 28, 453, 456);
  ctx.strokeStyle = "#f8d8a2";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  for (let i = 0; i < 11; i++) {
    ctx.beginPath();
    ctx.moveTo(68, 74 + i * 34);
    ctx.lineTo(i % 3 === 1 ? 355 : 434, 74 + i * 34);
    ctx.stroke();
  }
  function shadow(x, y, rx, ry) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, "#782750a6");
    gradient.addColorStop(1, "#a0495200");
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  shadow(0, 268, 302, 175);
  shadow(65, 272, 95, 104);
  if (side > 0) shadow(167, 347, 73, 67);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function makeBook(parent) {
  const book = group(parent, 0, -2.17, 0);
  book.rotation.x = 0.335;
  for (const side of [-1, 1]) {
    // Bend the cover, gilding and stacked pages along the same spine.
    function layer(width, depth, y, thickness, color, bend) {
      const geo = new RoundedBoxGeometry(width, thickness, depth, 5, Math.min(0.07, thickness / 2));
      const positions = geo.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        const x = width / 2 + side * positions.getX(i);
        const progress = x / width;
        positions.setY(i, positions.getY(i) + bend * (0.2 * progress));
        positions.setX(i, positions.getX(i) + side * progress * positions.getZ(i) * 0.12);
      }
      geo.computeVertexNormals();
      mesh(book, geo, color, side * width / 2, y, 0);
    }
    layer(3.43, 3.5, -0.41, 0.22, 0x1865ee, 0.62);
    layer(3.415, 3.48, -0.324, 0.046, 0xffae23, 0.62);
    const paper = pageTexture(side);
    for (let i = 0; i < 4; i++) {
      const width = 3.33 - i * 0.045;
      const geo = new THREE.BoxGeometry(width, 0.089, 3.25 - i * 0.025, 36, 1, 1);
      const positions = geo.attributes.position;
      for (let j = 0; j < positions.count; j++) {
        const x = width / 2 + side * positions.getX(j);
        const t = x / width;
        const wave = arc(x) * (0.46 + i * 0.171) + 0.09 * t;
        positions.setY(j, positions.getY(j) + wave);
        positions.setX(j, positions.getX(j) + side * t * positions.getZ(j) * 0.12);
      }
      geo.computeVertexNormals();
      const pages = mesh(book, geo, [0xe8a95e, 0xffdda0, 0xf9c075, 0xffd798][i], side * width / 2, -0.255 + i * 0.087);
      if (i === 3) {
        const front = pages.material.clone();
        front.color.set(0xffffff);
        front.map = paper;
        pages.material = geo.groups.map((_, index) => index === 2 ? front : pages.material);
      }
    }
    // The loose upper leaf lifts at the outer corner.
    const leaf = new THREE.PlaneGeometry(3.11, 3.08, 40, 1);
    leaf.rotateX(-Math.PI / 2);
    const positions = leaf.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = 1.555 + side * positions.getX(i);
      const t = x / 3.11;
      positions.setX(i, side * (x + t * positions.getZ(i) * 0.12));
      positions.setY(i, 0.06 + arc(x) + 0.084 * t + 0.2 * t ** 12);
    }
    leaf.computeVertexNormals();
    const page = mesh(book, leaf, 0xfffcf8);
    page.material.emissive.set(0x78684b);
    page.material.side = THREE.DoubleSide;
    page.material.map = paper;
  }
  ball(book, 0x1741af, 0, -0.4, 0, 0.276, 0.175, 1.836);
  tube(book, 0xffc12e, 0.032, [[-0.27, -0.33, 1.756], [0, -0.456, 1.84], [0.27, -0.33, 1.756]]);

  const ribbon = new THREE.PlaneGeometry(0.42, 1, 2, 20);
  const vertices = ribbon.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const t = 0.5 - vertices.getY(i);
    const x = vertices.getX(i);
    vertices.setXYZ(i, -1.78 + x - 0.205 * t, 0.22 - 0.809 * t ** 1.65 + (x === 0 ? 0.185 * t ** 5 : 0),
      1.49 + 0.38 * (1 - (1 - t) ** 4) + 0.103 * t ** 4);
  }
  ribbon.computeVertexNormals();
  mesh(book, ribbon, 0xff4545).material.side = THREE.DoubleSide;
}
