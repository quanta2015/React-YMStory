import * as THREE from "three";

export function group(parent, x = 0, y = 0, z = 0) {
  const object = new THREE.Group();
  parent.add(object);
  object.position.set(x, y, z);
  return object;
}

export function mesh(parent, geometry, color, x = 0, y = 0, z = 0) {
  const material = new THREE.MeshPhongMaterial({ color, specular: 0x24202b, shininess: 26 });
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

export function ball(parent, color, x, y, z, width, height = width, depth = width) {
  const segments = width < 0.12 ? 12 : width < 0.5 ? 24 : 48;
  const object = mesh(parent, new THREE.SphereGeometry(1, segments, segments * 0.75), color, x, y, z);
  object.scale.set(width, height, depth);
  return object;
}

export function cylinder(parent, color, top, bottom, height, x, y, z) {
  return mesh(parent, new THREE.CylinderGeometry(top, bottom, height, 32), color, x, y, z);
}

export function tube(parent, color, radius, points, segments = 24) {
  const path = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
  return mesh(parent, new THREE.TubeGeometry(path, segments, radius, 10), color);
}

export function decal(parent, x, y, z, width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  paint(canvas.getContext("2d"));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const object = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  );
  parent.add(object);
  object.position.set(x, y, z);
  return object;
}
