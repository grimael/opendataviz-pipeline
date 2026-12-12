import * as THREE from "three";
import { webglPixelRatio } from "./render-mode";

/**
 * Interactive 3D Holographic Globe for OpenDataViz Africa
 * Uses Three.js with a procedural point-cloud sphere, highlighted African coordinates,
 * continuous auto-rotation with interactive inertia on mouse/touch drag.
 */
export function initHeroGlobe3D(containerId: string = "hero-globe-3d") {
  const container = document.getElementById(containerId);
  if (!container) return;

  const width = container.clientWidth || 300;
  const height = container.clientHeight || 260;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
  camera.position.z = 210;

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(width, height);
  renderer.setPixelRatio(webglPixelRatio());
  // Purely decorative: the same information is available as text and charts.
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);

  // Group to rotate together
  const globeGroup = new THREE.Group();
  scene.add(globeGroup);

  // 1. Globe Wireframe Core Sphere
  const sphereGeo = new THREE.SphereGeometry(78, 36, 36);
  const sphereMat = new THREE.MeshBasicMaterial({
    color: 0x0284c7,
    wireframe: true,
    transparent: true,
    opacity: 0.15,
  });
  const sphereCore = new THREE.Mesh(sphereGeo, sphereMat);
  globeGroup.add(sphereCore);

  // 2. Data Points cloud on sphere
  const pointCount = 1200;
  const positions = new Float32Array(pointCount * 3);
  const colors = new Float32Array(pointCount * 3);

  const brandColor = new THREE.Color(0x2563eb);
  const cyanColor = new THREE.Color(0x0284c7);
  const goldColor = new THREE.Color(0xd97706);

  for (let i = 0; i < pointCount; i++) {
    const phi = Math.acos(-1 + (2 * i) / pointCount);
    const theta = Math.sqrt(pointCount * Math.PI) * phi;
    const r = 80;

    const x = r * Math.cos(theta) * Math.sin(phi);
    const y = r * Math.sin(theta) * Math.sin(phi);
    const z = r * Math.cos(phi);

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    // Highlight cluster around Africa coordinates
    const isAfricaRegion = y > -35 && y < 35 && z > 10;
    const chosenColor = isAfricaRegion ? (Math.random() > 0.4 ? cyanColor : goldColor) : brandColor;

    colors[i * 3] = chosenColor.r;
    colors[i * 3 + 1] = chosenColor.g;
    colors[i * 3 + 2] = chosenColor.b;
  }

  const pointGeo = new THREE.BufferGeometry();
  pointGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  pointGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const pointMat = new THREE.PointsMaterial({
    size: 2.2,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
  });
  const points = new THREE.Points(pointGeo, pointMat);
  globeGroup.add(points);

  // 3. Orbital glowing rings
  const ringGeo = new THREE.RingGeometry(95, 96.5, 64);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x0284c7,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.35,
  });
  const ring1 = new THREE.Mesh(ringGeo, ringMat);
  ring1.rotation.x = Math.PI / 2.3;
  globeGroup.add(ring1);

  const ring2 = new THREE.Mesh(ringGeo, ringMat.clone());
  ring2.rotation.x = Math.PI / 1.7;
  ring2.rotation.y = Math.PI / 6;
  (ring2.material as THREE.MeshBasicMaterial).opacity = 0.2;
  globeGroup.add(ring2);

  // Orientation initial focus on Africa
  globeGroup.rotation.y = 0.8;
  globeGroup.rotation.x = 0.25;

  // Mouse drag & interaction
  let isDragging = false;
  let prevMousePos = { x: 0, y: 0 };
  let velX = 0.0035;
  let velY = 0;

  const onPointerDown = (e: PointerEvent) => {
    isDragging = true;
    prevMousePos = { x: e.clientX, y: e.clientY };
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!isDragging) return;
    const deltaX = e.clientX - prevMousePos.x;
    const deltaY = e.clientY - prevMousePos.y;
    velX = deltaX * 0.005;
    velY = deltaY * 0.005;
    globeGroup.rotation.y += velX;
    globeGroup.rotation.x += velY;
    prevMousePos = { x: e.clientX, y: e.clientY };
  };

  const onPointerUp = () => {
    isDragging = false;
  };

  container.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);

  // Responsive resize
  const onResize = () => {
    if (!container) return;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w && h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
  };
  window.addEventListener("resize", onResize);

  let animFrameId: number;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function animate() {
    animFrameId = requestAnimationFrame(animate);

    if (!isDragging) {
      velX *= 0.96;
      velY *= 0.96;
      // Baseline steady rotation
      globeGroup.rotation.y += Math.max(0.004, Math.abs(velX)) * Math.sign(velX || 1);
      globeGroup.rotation.x += velY;
    }

    ring1.rotation.z += 0.006;
    ring2.rotation.z -= 0.004;

    renderer.render(scene, camera);
  }
  if (reduceMotion) {
    // Static, fully legible render: no perpetual rotation for users who ask
    // their system to reduce motion.
    renderer.render(scene, camera);
  } else {
    animate();
  }

  return () => {
    if (!reduceMotion) cancelAnimationFrame(animFrameId);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    renderer.dispose();
  };
}
