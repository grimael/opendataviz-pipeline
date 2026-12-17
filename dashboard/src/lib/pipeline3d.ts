import * as THREE from "three";
import { webglPixelRatio } from "./render-mode";

/**
 * Scènes 3D holographiques des pages Méthodologie et Données & indicateurs.
 *
 * - initPipeline3D : pipeline ETL en 5 nœuds séquentiels, flux de paquets
 *   cyan → ambre vers l'avant et boucle de contrôle qualité en retour, balayage
 *   rotatif doux de l'ensemble.
 * - initDataVault3D : archive de données en rotation continue — strates
 *   hexagonales (schéma en étoile / Parquet), anneaux de confinement, anneau
 *   de scan vertical, colis d'export en orbite et particules montantes.
 */

function glowTexture(hex: number, size = 128): THREE.CanvasTexture {
  const color = new THREE.Color(hex);
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.85)`);
  gradient.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, 0.32)`);
  gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addStudioLights(scene: THREE.Scene): void {
  scene.add(new THREE.AmbientLight(0x93b4ff, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(40, 70, 120);
  scene.add(key);
  const cyan = new THREE.PointLight(0x38bdf8, 420, 500, 1.5);
  cyan.position.set(-90, -20, 90);
  scene.add(cyan);
  const amber = new THREE.PointLight(0xfbbf24, 320, 460, 1.6);
  amber.position.set(95, 45, 80);
  scene.add(amber);
}

/* ========================================================================== */
/*  Pipeline ETL — Méthodologie (resources.astro)                             */
/* ========================================================================== */

export function initPipeline3D(containerId: string = "pipeline-3d-canvas") {
  const container = document.getElementById(containerId);
  if (!container) return;

  let width = container.clientWidth || 400;
  let height = container.clientHeight || 220;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
  camera.position.set(0, 6, 106);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(width, height);
  renderer.setPixelRatio(webglPixelRatio());
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  addStudioLights(scene);

  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  // Les 5 étapes du pipeline : extraction → schéma en étoile → imputation →
  // projections → contrôle qualité.
  const stageColors = [0x7d9fe8, 0x2563eb, 0x60a5fa, 0xfbbf24, 0xfb923c];
  const nodeCount = 5;
  const spacing = 22;
  const startX = -((nodeCount - 1) * spacing) / 2;

  interface PipelineNode {
    group: THREE.Group;
    halo: THREE.Sprite;
    torusA: THREE.Mesh;
    torusB: THREE.Mesh;
    core: THREE.Mesh;
    orbit: THREE.Mesh;
    baseY: number;
  }
  const nodes: PipelineNode[] = [];

  for (let i = 0; i < nodeCount; i++) {
    const nodeGroup = new THREE.Group();
    nodeGroup.position.set(startX + i * spacing, 0, 0);
    rootGroup.add(nodeGroup);

    const color = stageColors[i % stageColors.length];

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(color),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    halo.scale.setScalar(30);
    nodeGroup.add(halo);

    const torusMat = new THREE.MeshPhongMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.45,
      specular: 0xffffff,
      shininess: 70,
      transparent: true,
      opacity: 0.92,
    });
    const torusA = new THREE.Mesh(new THREE.TorusGeometry(6.1, 0.42, 12, 48), torusMat);
    nodeGroup.add(torusA);

    const torusB = new THREE.Mesh(new THREE.TorusGeometry(7.6, 0.16, 8, 56), torusMat.clone());
    (torusB.material as THREE.MeshPhongMaterial).opacity = 0.55;
    torusB.rotation.x = Math.PI / 2.6;
    nodeGroup.add(torusB);

    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.7, 1),
      new THREE.MeshPhongMaterial({
        color: 0xf8fafc,
        emissive: color,
        emissiveIntensity: 0.5,
        specular: 0xffffff,
        shininess: 90,
        flatShading: true,
      })
    );
    nodeGroup.add(core);

    const orbit = new THREE.Mesh(
      new THREE.RingGeometry(9.4, 9.6, 48),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.35, depthWrite: false })
    );
    orbit.rotation.x = Math.PI / 2.2;
    orbit.rotation.y = 0.3 * (i % 2 === 0 ? 1 : -1);
    nodeGroup.add(orbit);

    nodes.push({ group: nodeGroup, halo, torusA, torusB, core, orbit, baseY: 0 });
  }

  // Flux principal : ligne spline traversant les 5 nœuds.
  const curvePoints: THREE.Vector3[] = [];
  for (let i = 0; i < nodeCount; i++) {
    curvePoints.push(new THREE.Vector3(startX + i * spacing, Math.sin(i * 1.2) * 2.4, 0));
  }
  const spline = new THREE.CatmullRomCurve3(curvePoints);
  const tubeMesh = new THREE.Mesh(
    new THREE.TubeGeometry(spline, 96, 0.3, 8, false),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.3, depthWrite: false })
  );
  rootGroup.add(tubeMesh);

  // Boucle de retour (contrôle qualité) : courbe décalée sous le flux.
  const returnPoints = curvePoints.map((p, i) => new THREE.Vector3(p.x, p.y - 4.2 - (i % 2) * 0.8, -2.2));
  const returnSpline = new THREE.CatmullRomCurve3(returnPoints);
  const returnTube = new THREE.Mesh(
    new THREE.TubeGeometry(returnSpline, 96, 0.2, 6, false),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.22, depthWrite: false })
  );
  rootGroup.add(returnTube);

  // Paquets de données : flux avant (cyan → ambre) et retours qualité (émeraude).
  const forwardCount = 46;
  const backCount = 14;
  const packetCount = forwardCount + backCount;
  const packetPositions = new Float32Array(packetCount * 3);
  const packetColors = new Float32Array(packetCount * 3);
  const packetOffsets = new Float32Array(packetCount);

  const cCyan = new THREE.Color(0x7dd3fc);
  const cGold = new THREE.Color(0xfbbf24);
  const cGreen = new THREE.Color(0x34d399);

  for (let i = 0; i < packetCount; i++) {
    if (i < forwardCount) {
      packetOffsets[i] = i / forwardCount;
      const blend = cCyan.clone().lerp(cGold, i / forwardCount);
      packetColors[i * 3] = blend.r;
      packetColors[i * 3 + 1] = blend.g;
      packetColors[i * 3 + 2] = blend.b;
    } else {
      packetOffsets[i] = (i - forwardCount) / backCount;
      packetColors[i * 3] = cGreen.r;
      packetColors[i * 3 + 1] = cGreen.g;
      packetColors[i * 3 + 2] = cGreen.b;
    }
  }

  const packetGeo = new THREE.BufferGeometry();
  packetGeo.setAttribute("position", new THREE.BufferAttribute(packetPositions, 3));
  packetGeo.setAttribute("color", new THREE.BufferAttribute(packetColors, 3));
  const packetPoints = new THREE.Points(
    packetGeo,
    new THREE.PointsMaterial({
      size: 2.9,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  rootGroup.add(packetPoints);

  // Sol quadrillé en perspective, très discret.
  const grid = new THREE.GridHelper(136, 26, 0x3b82f6, 0x1e3a8a);
  grid.position.y = -15;
  const gridMat = grid.material as THREE.Material;
  gridMat.transparent = true;
  gridMat.opacity = 0.3;
  rootGroup.add(grid);

  // Interaction : parallaxe à la souris + glisser pour faire pivoter.
  let targetTiltX = 0.06;
  let targetTiltY = 0;
  let curTiltX = 0.06;
  let curTiltY = 0;
  let isDragging = false;
  let lastX = 0;
  let dragSpin = 0;
  let dragVelocity = 0;

  const onPointerDown = (event: PointerEvent) => {
    isDragging = true;
    lastX = event.clientX;
    dragVelocity = 0;
    container.classList.add("cursor-grabbing");
    try {
      container.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    if (isDragging) {
      const deltaX = event.clientX - lastX;
      lastX = event.clientX;
      dragSpin += deltaX * 0.006;
      dragVelocity = deltaX * 0.006;
      return;
    }
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    targetTiltY = nx * 0.32;
    targetTiltX = 0.06 - ny * 0.16;
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!isDragging) return;
    isDragging = false;
    container.classList.remove("cursor-grabbing");
    try {
      container.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };
  const onPointerLeave = () => {
    if (!isDragging) {
      targetTiltX = 0.06;
      targetTiltY = 0;
    }
  };

  container.addEventListener("pointerdown", onPointerDown);
  container.addEventListener("pointermove", onPointerMove);
  container.addEventListener("pointerup", onPointerUp);
  container.addEventListener("pointercancel", onPointerUp);
  container.addEventListener("pointerleave", onPointerLeave);

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    width = w;
    height = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (reduceMotion) renderer.render(scene, camera);
  };
  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
  }
  window.addEventListener("resize", resize);

  const renderFrame = (elapsed: number, delta: number) => {
    // Rotation douce de l'ensemble (balayage) + inertie de glissement.
    if (!isDragging) {
      dragVelocity *= Math.pow(0.92, delta * 60);
      dragSpin += dragVelocity * delta * 60;
      dragSpin *= Math.pow(0.985, delta * 60);
    }
    const sway = Math.sin(elapsed * 0.52) * 0.26;
    curTiltX += (targetTiltX - curTiltX) * Math.min(1, delta * 5);
    curTiltY += (targetTiltY - curTiltY) * Math.min(1, delta * 5);
    rootGroup.rotation.x = curTiltX;
    rootGroup.rotation.y = sway + curTiltY + dragSpin;

    nodes.forEach((node, idx) => {
      node.torusA.rotation.x = elapsed * (0.78 + idx * 0.07) + idx;
      node.torusA.rotation.y = elapsed * 0.58 + idx * 0.7;
      node.torusB.rotation.z = elapsed * (0.95 + idx * 0.06) * (idx % 2 === 0 ? 1 : -1);
      node.core.rotation.x = elapsed * 0.7 + idx;
      node.core.rotation.y = elapsed * 0.95 + idx * 0.6;
      node.orbit.rotation.z = elapsed * 0.62 * (idx % 2 === 0 ? 1 : -1);
      node.group.position.y = Math.sin(elapsed * 1.9 + idx * 1.25) * 1.7;
      const pulse = 0.5 + Math.sin(elapsed * 2 + idx * 0.9) * 0.16;
      (node.halo.material as THREE.SpriteMaterial).opacity = pulse;
    });

    // Flux avant + retours qualité.
    const posAttr = packetGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < packetCount; i++) {
      if (i < forwardCount) {
        const t = (((packetOffsets[i] + elapsed * 0.16) % 1) + 1) % 1;
        const pt = spline.getPoint(t);
        const wave = Math.sin(elapsed * 3 + i * 0.8) * 0.55;
        posAttr.setXYZ(i, pt.x, pt.y + wave, pt.z + Math.cos(elapsed * 2.4 + i) * 0.55);
      } else {
        const t = Math.min(1, Math.max(0, 1 - ((((packetOffsets[i] + elapsed * 0.11) % 1) + 1) % 1)));
        const pt = returnSpline.getPoint(t);
        posAttr.setXYZ(i, pt.x, pt.y + Math.sin(elapsed * 2.6 + i) * 0.4, pt.z);
      }
    }
    posAttr.needsUpdate = true;
    (packetPoints.material as THREE.PointsMaterial).size = 2.9 + Math.sin(elapsed * 2.2) * 0.35;
  };

  let rafId = 0;
  let lastTime = performance.now();
  let elapsed = 0;
  const animate = (now: number) => {
    rafId = requestAnimationFrame(animate);
    const delta = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += delta;
    renderFrame(elapsed, delta);
    renderer.render(scene, camera);
  };

  if (reduceMotion) renderFrame(2.4, 0.016);
  renderer.render(scene, camera);
  if (!reduceMotion) rafId = requestAnimationFrame(animate);

  return () => {
    cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
    window.removeEventListener("resize", resize);
    container.removeEventListener("pointerdown", onPointerDown);
    container.removeEventListener("pointermove", onPointerMove);
    container.removeEventListener("pointerup", onPointerUp);
    container.removeEventListener("pointercancel", onPointerUp);
    container.removeEventListener("pointerleave", onPointerLeave);
    renderer.dispose();
  };
}

/* ========================================================================== */
/*  Archive de données 3D — Données & indicateurs (marketplace.astro)         */
/* ========================================================================== */

export function initDataVault3D(containerId: string = "data-vault-3d") {
  const container = document.getElementById(containerId);
  if (!container) return;

  let width = container.clientWidth || 360;
  let height = container.clientHeight || 220;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
  camera.position.set(0, 13, 55);
  camera.lookAt(0, -1.6, 0);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(width, height);
  renderer.setPixelRatio(webglPixelRatio());
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  addStudioLights(scene);

  // Halo arrière (derrière le cylindre d'archives).
  const backHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(0x2563eb),
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  backHalo.scale.setScalar(62);
  backHalo.position.set(0, 1, -22);
  scene.add(backHalo);

  const root = new THREE.Group();
  scene.add(root);

  // --- Strates hexagonales de l'archive (Parquet / schéma en étoile) --------
  const slabPalette = [0x2563eb, 0x0ea5e9, 0x10b981, 0xf59e0b, 0xfb923c];
  const slabRadii = [11.2, 12.8, 10.6, 13.2, 11.6];
  const slabHeights = [1.9, 1.5, 2.1, 1.5, 1.8];
  const slabCount = 5;

  interface VaultSlab {
    mesh: THREE.Mesh;
    edges: THREE.LineSegments;
    baseY: number;
    baseRotY: number;
    index: number;
  }
  const slabs: VaultSlab[] = [];

  for (let i = 0; i < slabCount; i++) {
    const color = slabPalette[i];
    const radius = slabRadii[i];
    const geo = new THREE.CylinderGeometry(radius, radius, slabHeights[i], 6, 1, false);
    const mat = new THREE.MeshPhongMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.32,
      specular: 0xffffff,
      shininess: 80,
      transparent: true,
      opacity: 0.62,
      flatShading: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    const baseY = (i - (slabCount - 1) / 2) * 4.35;
    mesh.position.y = baseY;

    const edgesGeo = new THREE.EdgesGeometry(geo, 20);
    const edges = new THREE.LineSegments(
      edgesGeo,
      new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.55 })
    );
    mesh.add(edges);

    root.add(mesh);
    slabs.push({ mesh, edges, baseY, baseRotY: i * 0.32, index: i });
  }

  // Colonne lumineuse centrale qui traverse l'archive.
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 27, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  root.add(beam);

  // --- Anneaux de confinement (contre-rotation) ------------------------------
  const haloRings: THREE.Mesh[] = [];
  const ringSpecs: [number, number, number, number][] = [
    [15.2, 0.16, 0x7dd3fc, 0.4],
    [16.6, 0.12, 0x93c5fd, 0.3],
    [17.9, 0.1, 0xfbbf24, 0.24],
  ];
  ringSpecs.forEach(([radius, tube, color, opacity], idx) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, tube, 8, 96),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    ring.rotation.x = Math.PI / 2 + (idx - 1) * 0.09;
    ring.position.y = (idx - 1) * 6.5;
    root.add(ring);
    haloRings.push(ring);
  });

  // --- Anneau de scan vertical (balaye l'archive) ----------------------------
  const scanRing = new THREE.Mesh(
    new THREE.TorusGeometry(14.6, 0.3, 8, 96),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  scanRing.rotation.x = Math.PI / 2;
  root.add(scanRing);
  const scanGlow = new THREE.Mesh(
    new THREE.TorusGeometry(14.6, 1.0, 8, 96),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  scanGlow.rotation.x = Math.PI / 2;
  scanRing.add(scanGlow);

  // --- Colis d'export en orbite (CSV / JSON / Parquet) ------------------------
  const bundleGeo = new THREE.BoxGeometry(2.6, 2.6, 2.6);
  const bundleEdgeGeo = new THREE.EdgesGeometry(bundleGeo);
  const bundleColors = [0x7dd3fc, 0xfbbf24, 0x34d399, 0x93c5fd];
  interface ExportBundle {
    group: THREE.Group;
    orbitRadius: number;
    orbitY: number;
    speed: number;
    phase: number;
  }
  const bundles: ExportBundle[] = [];
  for (let i = 0; i < 4; i++) {
    const group = new THREE.Group();
    const solid = new THREE.Mesh(
      bundleGeo,
      new THREE.MeshPhongMaterial({
        color: bundleColors[i],
        emissive: bundleColors[i],
        emissiveIntensity: 0.45,
        specular: 0xffffff,
        shininess: 90,
        transparent: true,
        opacity: 0.85,
      })
    );
    group.add(solid);
    const edges = new THREE.LineSegments(
      bundleEdgeGeo,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 })
    );
    group.add(edges);
    root.add(group);
    bundles.push({
      group,
      orbitRadius: i % 2 === 0 ? 15.6 : 18.2,
      orbitY: i % 2 === 0 ? 6.2 : -5.4,
      speed: i % 2 === 0 ? 0.78 : -0.6,
      phase: (i * Math.PI) / 2,
    });
  }

  // --- Particules de données montantes ---------------------------------------
  const particleCount = 72;
  const particlePositions = new Float32Array(particleCount * 3);
  const particleColors = new Float32Array(particleCount * 3);
  const particleSeeds: { angle: number; radius: number; speed: number; offset: number }[] = [];
  const pCyan = new THREE.Color(0x7dd3fc);
  const pAmber = new THREE.Color(0xfbbf24);
  for (let i = 0; i < particleCount; i++) {
    particleSeeds.push({
      angle: Math.random() * Math.PI * 2,
      radius: 2.4 + Math.random() * 11.5,
      speed: 0.05 + Math.random() * 0.065,
      offset: Math.random(),
    });
    const blend = pCyan.clone().lerp(pAmber, Math.random());
    particleColors[i * 3] = blend.r;
    particleColors[i * 3 + 1] = blend.g;
    particleColors[i * 3 + 2] = blend.b;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
  particleGeo.setAttribute("color", new THREE.BufferAttribute(particleColors, 3));
  const particles = new THREE.Points(
    particleGeo,
    new THREE.PointsMaterial({
      size: 1.9,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  root.add(particles);

  // --- Socle holographique ---------------------------------------------------
  const pedestal = new THREE.Group();
  pedestal.position.y = -14.6;
  [18.4, 21.6].forEach((radius, idx) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius, radius + 0.32, 96),
      new THREE.MeshBasicMaterial({
        color: idx === 0 ? 0x7dd3fc : 0xfbbf24,
        transparent: true,
        opacity: idx === 0 ? 0.35 : 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    pedestal.add(ring);
  });
  scene.add(pedestal);

  // --- Interaction : parallaxe + glisser pour accélérer la rotation ----------
  let targetTiltX = 0.14;
  let targetTiltY = 0;
  let curTiltX = 0.14;
  let curTiltY = 0;
  let spinVelocity = 0;
  let isDragging = false;
  let lastX = 0;

  const onPointerDown = (event: PointerEvent) => {
    isDragging = true;
    lastX = event.clientX;
    spinVelocity = 0;
    container.classList.add("cursor-grabbing");
    try {
      container.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    if (isDragging) {
      const deltaX = event.clientX - lastX;
      lastX = event.clientX;
      spinVelocity = deltaX * 0.008;
      return;
    }
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    targetTiltY = nx * 0.26;
    targetTiltX = 0.14 - ny * 0.14;
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!isDragging) return;
    isDragging = false;
    container.classList.remove("cursor-grabbing");
    try {
      container.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };
  const onPointerLeave = () => {
    if (!isDragging) {
      targetTiltX = 0.14;
      targetTiltY = 0;
    }
  };

  container.addEventListener("pointerdown", onPointerDown);
  container.addEventListener("pointermove", onPointerMove);
  container.addEventListener("pointerup", onPointerUp);
  container.addEventListener("pointercancel", onPointerUp);
  container.addEventListener("pointerleave", onPointerLeave);

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    width = w;
    height = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (reduceMotion) renderer.render(scene, camera);
  };
  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
  }
  window.addEventListener("resize", resize);

  let vaultSpin = 0;

  const renderFrame = (elapsed: number, delta: number) => {
    if (!isDragging) {
      spinVelocity *= Math.pow(0.9, delta * 60);
    }
    // Rotation continue de l'archive + inertie résiduelle du glissement.
    vaultSpin += (0.62 + spinVelocity) * delta;
    curTiltX += (targetTiltX - curTiltX) * Math.min(1, delta * 5);
    curTiltY += (targetTiltY - curTiltY) * Math.min(1, delta * 5);
    root.rotation.y = vaultSpin;
    root.rotation.x = curTiltX;
    root.rotation.z = curTiltY * 0.4;

    // Strates : flottement + contre-rotation propre.
    slabs.forEach((slab) => {
      slab.mesh.position.y = slab.baseY + Math.sin(elapsed * 1.8 + slab.index * 0.85) * 0.6;
      slab.mesh.rotation.y = slab.baseRotY + Math.sin(elapsed * 0.95 + slab.index) * 0.24 + slab.index * 0.055 * elapsed;
    });

    // Anneaux de confinement : rotation dans leur plan.
    haloRings.forEach((ring, idx) => {
      ring.rotation.z = elapsed * (0.5 + idx * 0.16) * (idx % 2 === 0 ? 1 : -1);
    });

    // Scan vertical.
    const scanPhase = Math.sin(elapsed * 1.1);
    scanRing.position.y = scanPhase * 12.2;
    (scanRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.cos(elapsed * 1.1) * 0.25;

    // Colis d'export en orbite et culbute.
    bundles.forEach((bundle) => {
      const angle = elapsed * bundle.speed + bundle.phase;
      bundle.group.position.set(
        Math.cos(angle) * bundle.orbitRadius,
        bundle.orbitY + Math.sin(elapsed * 1.4 + bundle.phase) * 1.6,
        Math.sin(angle) * bundle.orbitRadius
      );
      bundle.group.rotation.x = elapsed * 1.05 + bundle.phase;
      bundle.group.rotation.y = elapsed * 0.9 + bundle.phase;
    });

    // Particules montantes.
    const posAttr = particleGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < particleCount; i++) {
      const seed = particleSeeds[i];
      const t = (seed.offset + elapsed * seed.speed) % 1;
      const y = -14 + t * 28;
      const angle = seed.angle + elapsed * 0.12;
      const shrink = 0.75 + Math.sin(t * Math.PI) * 0.25;
      posAttr.setXYZ(i, Math.cos(angle) * seed.radius * shrink, y, Math.sin(angle) * seed.radius * shrink);
    }
    posAttr.needsUpdate = true;

    beam.material.opacity = 0.45 + Math.sin(elapsed * 2.4) * 0.12;
    pedestal.rotation.y = -elapsed * 0.15;
    (backHalo.material as THREE.SpriteMaterial).opacity = 0.42 + Math.sin(elapsed * 0.9) * 0.12;
  };

  let rafId = 0;
  let lastTime = performance.now();
  let elapsed = 0;
  const animate = (now: number) => {
    rafId = requestAnimationFrame(animate);
    const delta = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += delta;
    renderFrame(elapsed, delta);
    renderer.render(scene, camera);
  };

  if (reduceMotion) renderFrame(1.6, 0.016);
  renderer.render(scene, camera);
  if (!reduceMotion) rafId = requestAnimationFrame(animate);

  return () => {
    cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
    window.removeEventListener("resize", resize);
    container.removeEventListener("pointerdown", onPointerDown);
    container.removeEventListener("pointermove", onPointerMove);
    container.removeEventListener("pointerup", onPointerUp);
    container.removeEventListener("pointercancel", onPointerUp);
    container.removeEventListener("pointerleave", onPointerLeave);
    renderer.dispose();
  };
}
