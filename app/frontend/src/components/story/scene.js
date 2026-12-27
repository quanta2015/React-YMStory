import * as THREE from "three";
import { makeBook } from "./book";
import { makeMascot } from "./mascot";
import { makeSky } from "./sky";
import { group } from "./shapes";

export function mountStory(canvas) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
  if (!context) return;
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new THREE.Scene();
  // Leave room for the hanging ribbon at the lowest point of the book’s motion.
  const camera = new THREE.OrthographicCamera(-4.55, 4.55, 3.26, -3.5, 0.1, 50);
  camera.position.z = 14;
  const stage = group(scene);
  makeBook(stage);
  const { head, eyes, smile, arm } = makeMascot(stage);
  const animateSky = makeSky(stage);
  const sun = new THREE.DirectionalLight(0xfff4ec, 1.74);
  sun.position.set(-5, 6, 6);
  const rim = new THREE.DirectionalLight(0xfff7ec, 3.6);
  rim.position.set(4, 2, -6);
  const fill = new THREE.DirectionalLight(0xffefe2, 0.81);
  fill.position.set(3, -2, 5);
  scene.add(fill, new THREE.HemisphereLight(0xe2edff, 0xffdbeb, 1.47), sun, rim);

  let frame, last = 0, time = 0, wave = 0;
  let x = 0, y = 0, targetX = 0, targetY = 0;
  let paused = true;
  function draw() {
    const beat = Math.sin(time * 2.3);
    stage.rotation.y = x * 0.058;
    stage.rotation.x = y * 0.026;
    stage.position.y = 0.04 * Math.sin(time * 1.69);
    head.rotation.set(0.052 * y + 0.015 * beat, 0.1 * x, 0.027 * beat - 0.028);
    const blink = Math.min(1, Math.abs((time + 1) % 4.1 - 2.05) * 8);
    eyes.forEach(eye => { eye.scale.y = 0.07 + 0.93 * blink; });
    smile.scale.y = 0.95 + Math.sin(time * 9) * 0.14 + Math.sin(time * 5) * 0.09;
    arm.rotation.z = -0.115 + Math.sin(time * 8) * (wave + Math.max(0, Math.cos(time * 1.47)) ** 6) * 0.22;
    animateSky(time);
    renderer.render(scene, camera);
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - last < 1000 / 30 - 1) return;
    const dt = Math.min((now - last) / 1000, 0.067);
    last = now;
    time += dt;
    x += (targetX - x) * dt * 5;
    y += (targetY - y) * dt * 5;
    wave = Math.max(0, wave - dt);
    draw();
  }
  function resize() {
    if (!canvas.clientWidth || context.isContextLost()) return;
    const w = Math.min(canvas.clientWidth * Math.min(2, Math.max(1.5, window.devicePixelRatio)), 1400);
    renderer.setSize(w, w * (camera.top - camera.bottom) / (camera.right - camera.left), false);
    draw();
  }
  function follow(event) {
    targetX = 2 * event.clientX / window.innerWidth - 1;
    targetY = 2 * event.clientY / window.innerHeight - 1;
  }
  function greet() {
    if (!paused) wave = 1.2;
  }
  function play() {
    cancelAnimationFrame(frame);
    if (!paused && !document.hidden && !context.isContextLost()) frame = requestAnimationFrame(tick);
  }
  function hide() {
    canvas.classList.remove("is-ready");
    cancelAnimationFrame(frame);
  }
  function show() {
    resize();
    canvas.classList.add("is-ready");
    play();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  document.addEventListener("visibilitychange", play);
  window.addEventListener("pointermove", follow);
  canvas.addEventListener("pointerdown", greet);
  canvas.addEventListener("webglcontextlost", hide);
  canvas.addEventListener("webglcontextrestored", show);
  show();
  return {
    pause(value) {
      paused = value;
      play();
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", play);
      window.removeEventListener("pointermove", follow);
      canvas.removeEventListener("pointerdown", greet);
      canvas.removeEventListener("webglcontextlost", hide);
      canvas.removeEventListener("webglcontextrestored", show);
      scene.traverse((object) => {
        object.geometry?.dispose();
        for (const material of [].concat(object.material || [])) {
          material.map?.dispose();
          material.dispose();
        }
      });
      renderer.dispose();
    }
  };
}
