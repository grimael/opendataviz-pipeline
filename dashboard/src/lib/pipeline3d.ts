import * as THREE from "three";
import { webglPixelRatio } from "./render-mode";

/**
 * 3D Data Pipeline Visualizer for Méthodologie (resources.astro)
 * Renders an interactive 3D stage with floating pipeline node rings,
 * pulsing data particles flowing across the pipeline stages, and tilt interaction.
 */
export function initPipeline3D(containerId: string = "pipeline-3d-canvas") {
  const container = document.getElementById(containerId);
  if (!container) return;

  let width = container.clientWidth || 400;
  let height = container.clientHeight || 220;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
  camera.position.set(0, 5, 120);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(width, height);
  renderer.setPixelRatio(webglPixelRatio());
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);

  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const stageColors = [
    0x7d9fe8, // Light cobalt (Extraction)
    0x1d4ed8, // Cobalt (DuckDB Star Schema)
    0x172554, // Navy (ML Imputation)
    0xb45309, // Gold (Projections 5y)
    0xc2673d, // Clay (Quality Controls)
  ];

  const nodeCount = 5;
  const spacing = 22;
  const startX = -((nodeCount - 1) * spacing) / 2;
  const nodes: { mesh: THREE.Group; baseColor: number; ring: THREE.Mesh }[] = [];

  for (let i = 0; i < nodeCount; i++) {
    const nodeGroup = new THREE.Group();
    nodeGroup.position.set(startX + i * spacing, 0, 0);

    const torusGeo = new THREE.TorusGeometry(5, 0.45, 16, 36);
    const torusMat = new THREE.MeshBasicMaterial({
      color: stageColors[i],
      transparent: true,
      opacity: 0.85,
      wireframe: true,
    });
    const torusMesh = new THREE.Mesh(torusGeo, torusMat);
    nodeGroup.add(torusMesh);

    const coreGeo = new THREE.IcosahedronGeometry(2.6, 1);
    const coreMat = new THREE.MeshBasicMaterial({
      color: stageColors[i],
      wireframe: false,
      transparent: true,
      opacity: 0.65,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    nodeGroup.add(coreMesh);

    const orbitRingGeo = new THREE.RingGeometry(6.5, 6.7, 32);
    const orbitRingMat = new THREE.MeshBasicMaterial({
      color: stageColors[i],
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.35,
    });
    const orbitRing = new THREE.Mesh(orbitRingGeo, orbitRingMat);
    orbitRing.rotation.x = Math.PI / 2.5;
    nodeGroup.add(orbitRing);

    rootGroup.add(nodeGroup);
    nodes.push({ mesh: nodeGroup, baseColor: stageColors[i], ring: torusMesh });
  }

  const curvePoints: THREE.Vector3[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const x = startX + i * spacing;
    curvePoints.push(new THREE.Vector3(x, Math.sin(i * 1.2) * 3, 0));
  }
  const spline = new THREE.CatmullRomCurve3(curvePoints);
  const tubeGeo = new THREE.TubeGeometry(spline, 64, 0.4, 8, false);
  const tubeMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.35,
    wireframe: true,
  });
  const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
  rootGroup.add(tubeMesh);

  const packetCount = 40;
  const packetPositions = new Float32Array(packetCount * 3);
  const packetOffsets = new Float32Array(packetCount);
  const packetColors = new Float32Array(packetCount * 3);

  const c1 = new THREE.Color(0x38bdf8);
  const c2 = new THREE.Color(0xf59e0b);

  for (let i = 0; i < packetCount; i++) {
    packetOffsets[i] = i / packetCount;
    const pt = spline.getPoint(packetOffsets[i]);
    packetPositions[i * 3] = pt.x;
    packetPositions[i * 3 + 1] = pt.y;
    packetPositions[i * 3 + 2] = pt.z;

    const blendColor = c1.clone().lerp(c2, i / packetCount);
    packetColors[i * 3] = blendColor.r;
    packetColors[i * 3 + 1] = blendColor.g;
    packetColors[i * 3 + 2] = blendColor.b;
  }

  const packetGeo = new THREE.BufferGeometry();
  packetGeo.setAttribute("position", new THREE.BufferAttribute(packetPositions, 3));
  packetGeo.setAttribute("color", new THREE.BufferAttribute(packetColors, 3));

  const packetMat = new THREE.PointsMaterial({
    size: 2.8,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
  });
  const packetPoints = new THREE.Points(packetGeo, packetMat);
  rootGroup.add(packetPoints);

  const gridHelper = new THREE.GridHelper(120, 20, 0x0284c7, 0x1e293b);
  gridHelper.position.y = -14;
  gridHelper.material.opacity = 0.25;
  gridHelper.material.transparent = true;
  rootGroup.add(gridHelper);

  let targetRotX = 0.08;
  let targetRotY = 0;
  let curRotX = 0.08;
  let curRotY = 0;

  const onMouseMove = (e: MouseEvent) => {
    const rect = container.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    targetRotY = nx * 0.35;
    targetRotX = -ny * 0.2 + 0.08;
  };

  const onMouseLeave = () => {
    targetRotX = 0.08;
    targetRotY = 0;
  };

  container.addEventListener("mousemove", onMouseMove);
  container.addEventListener("mouseleave", onMouseLeave);

  const handleResize = () => {
    if (!container) return;
    width = container.clientWidth || 400;
    height = container.clientHeight || 220;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  window.addEventListener("resize", handleResize);

  let reqId: number;
  let clock = 0;

  const animate = () => {
    reqId = requestAnimationFrame(animate);
    clock += 0.015;

    curRotX += (targetRotX - curRotX) * 0.08;
    curRotY += (targetRotY - curRotY) * 0.08;
    rootGroup.rotation.x = curRotX;
    rootGroup.rotation.y = curRotY;

    nodes.forEach((n, idx) => {
      n.mesh.rotation.y += 0.02 + idx * 0.003;
      n.ring.rotation.x += 0.015;
      n.mesh.position.y = Math.sin(clock * 2 + idx * 1.3) * 1.8;
    });

    const posAttr = packetGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < packetCount; i++) {
      packetOffsets[i] = (packetOffsets[i] + 0.004) % 1;
      const pt = spline.getPoint(packetOffsets[i]);
      posAttr.setXYZ(i, pt.x, pt.y + Math.sin(clock * 3 + i) * 0.5, pt.z + Math.cos(clock * 3 + i) * 0.5);
    }
    posAttr.needsUpdate = true;

    renderer.render(scene, camera);
  };

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // Static frame for users who ask their system to reduce motion.
    renderer.render(scene, camera);
  } else {
    animate();
  }

  return () => {
    cancelAnimationFrame(reqId);
    window.removeEventListener("resize", handleResize);
    container.removeEventListener("mousemove", onMouseMove);
    container.removeEventListener("mouseleave", onMouseLeave);
    renderer.dispose();
  };
}

/**
 * 3D Multidimensional Statistical Cube for Studio d'Analyse (statistiques.astro)
 */
export function initStatStudio3D(containerId: string = "studio-cube-3d") {
  const container = document.getElementById(containerId);
  if (!container) return;

  let width = container.clientWidth || 320;
  let height = container.clientHeight || 260;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
  camera.position.set(45, 35, 55);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(width, height);
  renderer.setPixelRatio(webglPixelRatio());
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);

  const cubeGroup = new THREE.Group();
  scene.add(cubeGroup);

  const size = 3;
  const gap = 6.5;
  const cubes: { mesh: THREE.Mesh; ox: number; oy: number; oz: number; speed: number }[] = [];

  const polePalette = [0x1d4ed8, 0x172554, 0xb45309, 0xc2673d];
  const geom = new THREE.BoxGeometry(4.2, 4.2, 4.2);
  const edgesGeom = new THREE.EdgesGeometry(geom);

  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      for (let z = 0; z < size; z++) {
        const px = (x - (size - 1) / 2) * gap;
        const py = (y - (size - 1) / 2) * gap;
        const pz = (z - (size - 1) / 2) * gap;

        const color = polePalette[(x + y + z) % polePalette.length];
        const mat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.35 + (y / size) * 0.45,
          wireframe: false,
        });

        const cube = new THREE.Mesh(geom, mat);
        cube.position.set(px, py, pz);

        const lineMat = new THREE.LineBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.45,
        });
        const line = new THREE.LineSegments(edgesGeom, lineMat);
        cube.add(line);

        cubeGroup.add(cube);
        cubes.push({ mesh: cube, ox: px, oy: py, oz: pz, speed: 0.02 + Math.random() * 0.02 });
      }
    }
  }

  const axesLen = 18;
  const axesMaterial = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.5 });
  const axesGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-axesLen, -axesLen, -axesLen),
    new THREE.Vector3(axesLen + 5, -axesLen, -axesLen),
    new THREE.Vector3(-axesLen, -axesLen, -axesLen),
    new THREE.Vector3(-axesLen, axesLen + 5, -axesLen),
    new THREE.Vector3(-axesLen, -axesLen, -axesLen),
    new THREE.Vector3(-axesLen, -axesLen, axesLen + 5),
  ]);
  const axesMesh = new THREE.LineSegments(axesGeom, axesMaterial);
  cubeGroup.add(axesMesh);

  const ringGeo = new THREE.RingGeometry(22, 22.4, 48);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.3 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  cubeGroup.add(ring);

  let isDragging = false;
  let prevMouseX = 0;
  let prevMouseY = 0;
  let velX = 0.005;
  let velY = 0.003;

  const onPointerDown = (e: MouseEvent | TouchEvent) => {
    isDragging = true;
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    prevMouseX = clientX;
    prevMouseY = clientY;
  };

  const onPointerMove = (e: MouseEvent | TouchEvent) => {
    if (!isDragging) return;
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    const deltaX = clientX - prevMouseX;
    const deltaY = clientY - prevMouseY;
    velX = deltaX * 0.006;
    velY = deltaY * 0.006;
    cubeGroup.rotation.y += velX;
    cubeGroup.rotation.x += velY;
    prevMouseX = clientX;
    prevMouseY = clientY;
  };

  const onPointerUp = () => {
    isDragging = false;
  };

  container.addEventListener("mousedown", onPointerDown);
  window.addEventListener("mousemove", onPointerMove);
  window.addEventListener("mouseup", onPointerUp);
  container.addEventListener("touchstart", onPointerDown, { passive: true });
  window.addEventListener("touchmove", onPointerMove, { passive: true });
  window.addEventListener("touchend", onPointerUp);

  const handleResize = () => {
    if (!container) return;
    width = container.clientWidth || 320;
    height = container.clientHeight || 260;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  window.addEventListener("resize", handleResize);

  let reqId: number;
  let t = 0;

  const animate = () => {
    reqId = requestAnimationFrame(animate);
    t += 0.015;

    if (!isDragging) {
      velX *= 0.95;
      velY *= 0.95;
      cubeGroup.rotation.y += 0.007 + velX;
      cubeGroup.rotation.x += 0.003 + velY;
    }

    cubes.forEach((c, idx) => {
      const offset = Math.sin(t * 1.5 + idx * 0.2) * 0.6;
      c.mesh.position.set(c.ox + (c.ox !== 0 ? Math.sign(c.ox) * offset : 0), c.oy + (c.oy !== 0 ? Math.sign(c.oy) * offset : 0), c.oz + (c.oz !== 0 ? Math.sign(c.oz) * offset : 0));
    });

    renderer.render(scene, camera);
  };

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // Static frame for users who ask their system to reduce motion.
    renderer.render(scene, camera);
  } else {
    animate();
  }

  return () => {
    cancelAnimationFrame(reqId);
    window.removeEventListener("resize", handleResize);
    container.removeEventListener("mousedown", onPointerDown);
    window.removeEventListener("mousemove", onPointerMove);
    window.removeEventListener("mouseup", onPointerUp);
    renderer.dispose();
  };
}

export function initDataVault3D(containerId: string = "data-vault-3d") {
  const container = document.getElementById(containerId);
  if (!container) return;

  let width = container.clientWidth || 320;
  let height = container.clientHeight || 220;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
  camera.position.set(38, 26, 42);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(width, height);
  renderer.setPixelRatio(webglPixelRatio());
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);

  const root = new THREE.Group();
  scene.add(root);

  // Columnar Data Slabs (representing Parquet / Star Schema blocks)
  const slabCount = 5;
  const slabs: { mesh: THREE.Mesh; baseZ: number; speed: number }[] = [];
  const slabColors = [0x0284c7, 0x2563eb, 0x10b981, 0xd97706, 0x8b5cf6];

  for (let i = 0; i < slabCount; i++) {
    const geo = new THREE.BoxGeometry(16, 2.2, 16);
    const mat = new THREE.MeshBasicMaterial({
      color: slabColors[i],
      transparent: true,
      opacity: 0.55,
      wireframe: false,
    });
    const slab = new THREE.Mesh(geo, mat);
    slab.position.y = (i - (slabCount - 1) / 2) * 5;
    root.add(slab);

    // Edge wireframe highlight
    const edgeGeo = new THREE.EdgesGeometry(geo);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 });
    const edgeLine = new THREE.LineSegments(edgeGeo, edgeMat);
    slab.add(edgeLine);

    slabs.push({ mesh: slab, baseZ: slab.position.y, speed: 0.02 + i * 0.005 });
  }

  // Floating Data Export Bundles (Cubes representing CSV / Excel / Parquet)
  const bundleGeo = new THREE.BoxGeometry(3.5, 3.5, 3.5);
  const bundleMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true });
  const bundles: THREE.Mesh[] = [];

  for (let j = 0; j < 4; j++) {
    const bMesh = new THREE.Mesh(bundleGeo, bundleMat);
    root.add(bMesh);
    bundles.push(bMesh);
  }

  // Target tilt
  let targetRotY = 0;
  let curRotY = 0;

  const onMouseMove = (e: MouseEvent) => {
    const rect = container.getBoundingClientRect();
    targetRotY = (((e.clientX - rect.left) / rect.width) * 2 - 1) * 0.5;
  };
  container.addEventListener("mousemove", onMouseMove);

  const handleResize = () => {
    if (!container) return;
    width = container.clientWidth || 320;
    height = container.clientHeight || 220;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  };
  window.addEventListener("resize", handleResize);

  let reqId: number;
  let clock = 0;

  const animate = () => {
    reqId = requestAnimationFrame(animate);
    clock += 0.015;

    curRotY += (targetRotY - curRotY) * 0.08;
    root.rotation.y = clock * 0.35 + curRotY;

    // Slabs wave floating
    slabs.forEach((s, idx) => {
      s.mesh.position.y = s.baseZ + Math.sin(clock * 2 + idx * 0.8) * 0.6;
      s.mesh.rotation.y = Math.sin(clock + idx) * 0.05;
    });

    // Orbiting export bundles
    bundles.forEach((b, idx) => {
      const angle = clock * 0.8 + (idx * Math.PI * 2) / 4;
      b.position.set(Math.cos(angle) * 16, Math.sin(clock * 1.5 + idx) * 5, Math.sin(angle) * 16);
      b.rotation.x += 0.02;
      b.rotation.y += 0.02;
    });

    renderer.render(scene, camera);
  };

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // Static frame for users who ask their system to reduce motion.
    renderer.render(scene, camera);
  } else {
    animate();
  }

  return () => {
    cancelAnimationFrame(reqId);
    window.removeEventListener("resize", handleResize);
    container.removeEventListener("mousemove", onMouseMove);
    renderer.dispose();
  };
}
