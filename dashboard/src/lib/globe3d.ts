import * as THREE from "three";
import { webglPixelRatio } from "./render-mode";

/**
 * Globe 3D holographique — Vue d'ensemble (index.astro)
 *
 * L'Afrique n'est plus un simple nuage de points : le continent est peint sur
 * une texture équirectangulaire à partir du GeoJSON officiel (africa.geojson),
 * puis drapé sur la sphère. Le globe tourne en continu autour de son axe incliné,
 * avec arcs de données entre capitales, marqueurs lumineux, anneaux orbitaux et
 * halo atmosphérique. Le glisser-déposer ajoute de l'inertie.
 */

const DEG = Math.PI / 180;
const GLOBE_RADIUS = 72;
const LAND_RADIUS = GLOBE_RADIUS + 0.7;
const CAMERA_Z = 292;

type LonLat = [number, number];
type Ring = LonLat[];
type Polygon = Ring[];

interface AfricaFeature {
  properties?: Record<string, string>;
  geometry?: { type?: string; coordinates?: unknown };
}

/** Capitales reliées par les arcs de données (marqueurs + arcs). */
const CITY_MARKERS: { name: string; lon: number; lat: number }[] = [
  { name: "Dakar", lon: -17.45, lat: 14.69 },
  { name: "Casablanca", lon: -7.59, lat: 33.57 },
  { name: "Lagos", lon: 3.38, lat: 6.52 },
  { name: "Kinshasa", lon: 15.27, lat: -4.44 },
  { name: "Addis-Abeba", lon: 38.75, lat: 9.03 },
  { name: "Nairobi", lon: 36.82, lat: -1.29 },
  { name: "Johannesburg", lon: 28.05, lat: -26.2 },
  { name: "Le Caire", lon: 31.24, lat: 30.04 },
];

const ARC_PAIRS: [number, number][] = [
  [0, 1],
  [1, 7],
  [2, 3],
  [2, 4],
  [4, 5],
  [5, 6],
  [3, 6],
];

/** Conversion longitude/latitude → point sur la sphère (même convention que SphereGeometry + texture équirect). */
function llToVec(lon: number, lat: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

function featurePolygons(feature: AfricaFeature): Polygon[] {
  const geometry = feature.geometry;
  if (!geometry?.coordinates) return [];
  if (geometry.type === "Polygon") return [geometry.coordinates as Polygon];
  if (geometry.type === "MultiPolygon") return geometry.coordinates as Polygon[];
  return [];
}

/** Halo radial doux (sprite) pour l'atmosphère et les lueurs chaudes. */
function radialGlowTexture(stops: [number, string][], size = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Peint l'Afrique (et ses frontières) sur une texture équirectangulaire
 * transparente : dégradé or/ambre du nord au sud, liseré clair, halo chaud.
 */
function buildAfricaTexture(features: AfricaFeature[]): THREE.CanvasTexture {
  const W = 2048;
  const H = 1024;
  const px = (lon: number) => ((lon + 180) / 360) * W;
  const py = (lat: number) => ((90 - lat) / 180) * H;

  const tracePolygon = (ctx: CanvasRenderingContext2D, polygon: Polygon) => {
    ctx.beginPath();
    for (const ring of polygon) {
      if (!ring || ring.length < 3) continue;
      ring.forEach(([lon, lat], index) => {
        if (index === 0) ctx.moveTo(px(lon), py(lat));
        else ctx.lineTo(px(lon), py(lat));
      });
      ctx.closePath();
    }
  };

  // 1. Masque blanc de tous les polygones (trous gérés par evenodd).
  const mask = document.createElement("canvas");
  mask.width = W;
  mask.height = H;
  const maskCtx = mask.getContext("2d")!;
  maskCtx.fillStyle = "#ffffff";
  for (const feature of features) {
    for (const polygon of featurePolygons(feature)) {
      tracePolygon(maskCtx, polygon);
      maskCtx.fill("evenodd");
    }
  }

  // 2. Dégradé or → ambre limité au continent.
  const land = document.createElement("canvas");
  land.width = W;
  land.height = H;
  const landCtx = land.getContext("2d")!;
  const gradient = landCtx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, "#ffe7ae");
  gradient.addColorStop(0.3, "#fbc667");
  gradient.addColorStop(0.52, "#f2a43c");
  gradient.addColorStop(0.76, "#dd8123");
  gradient.addColorStop(1, "#b95f18");
  landCtx.fillStyle = gradient;
  landCtx.fillRect(0, 0, W, H);
  landCtx.globalCompositeOperation = "destination-in";
  landCtx.drawImage(mask, 0, 0);

  // 3. Composition finale : halo chaud, continent, frontières.
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;

  ctx.save();
  ctx.shadowColor = "rgba(251, 191, 36, 0.95)";
  ctx.shadowBlur = 22;
  ctx.drawImage(land, 0, 0);
  ctx.drawImage(land, 0, 0);
  ctx.restore();
  ctx.drawImage(land, 0, 0);

  ctx.strokeStyle = "rgba(255, 245, 222, 0.82)";
  ctx.lineWidth = 2.2;
  ctx.lineJoin = "round";
  for (const feature of features) {
    for (const polygon of featurePolygons(feature)) {
      tracePolygon(ctx, polygon);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(out);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

export function initHeroGlobe3D(containerId: string = "hero-globe-3d") {
  const container = document.getElementById(containerId);
  if (!container) return;

  let width = container.clientWidth || 320;
  let height = container.clientHeight || 224;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 2000);
  camera.position.set(0, 0, CAMERA_Z);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(width, height);
  renderer.setPixelRatio(webglPixelRatio());
  // Purely decorative: the same information is available as text and charts.
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // --- Lumières -------------------------------------------------------------
  scene.add(new THREE.AmbientLight(0x8ea8e0, 1.35));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.7);
  keyLight.position.set(90, 130, 170);
  scene.add(keyLight);
  const rimLight = new THREE.PointLight(0x38bdf8, 120, 420, 1.6);
  rimLight.position.set(-130, -60, 110);
  scene.add(rimLight);

  // --- Halos (derrière le globe) -------------------------------------------
  const atmoTexture = radialGlowTexture([
    [0, "rgba(37, 99, 235, 0.0)"],
    [0.52, "rgba(37, 99, 235, 0.05)"],
    [0.64, "rgba(56, 189, 248, 0.34)"],
    [0.74, "rgba(37, 99, 235, 0.16)"],
    [1, "rgba(14, 165, 233, 0)"],
  ]);
  const atmoHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: atmoTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  atmoHalo.scale.setScalar(GLOBE_RADIUS * 3.05);
  atmoHalo.position.z = -46;
  scene.add(atmoHalo);

  const warmTexture = radialGlowTexture([
    [0, "rgba(251, 191, 36, 0.3)"],
    [0.55, "rgba(245, 158, 11, 0.08)"],
    [1, "rgba(245, 158, 11, 0)"],
  ]);
  const warmHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: warmTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  warmHalo.scale.setScalar(GLOBE_RADIUS * 1.45);
  warmHalo.position.set(6, 2, -24);
  scene.add(warmHalo);

  // --- Anneaux orbitaux (hors de l'axe du globe) ----------------------------
  const orbitGroup = new THREE.Group();
  scene.add(orbitGroup);

  const createOrbitRing = (radius: number, tube: number, color: number, opacity: number, tiltX: number, tiltZ: number) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, tube, 8, 160),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    );
    ring.rotation.x = Math.PI / 2 - tiltX;
    ring.rotation.z = tiltZ;
    orbitGroup.add(ring);
    return ring;
  };
  const ringA = createOrbitRing(90, 0.3, 0x7dd3fc, 0.4, 0.46, 0.18);
  const ringB = createOrbitRing(101, 0.22, 0x93c5fd, 0.22, 0.3, -0.35);
  const ringC = createOrbitRing(84, 0.2, 0xfbbf24, 0.28, 0.62, 0.5);

  // --- Axe incliné + globe ---------------------------------------------------
  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = -0.3;
  tiltGroup.rotation.x = 0.08;
  scene.add(tiltGroup);

  const globeGroup = new THREE.Group();
  // Oriente l'Afrique (≈ 20° E) face à la caméra au premier rendu.
  globeGroup.rotation.y = -1.92;
  tiltGroup.add(globeGroup);

  const oceanMat = new THREE.MeshPhongMaterial({
    color: 0x0d2c62,
    emissive: 0x061633,
    specular: 0x1e40af,
    shininess: 9,
  });
  const ocean = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS, 96, 64), oceanMat);
  globeGroup.add(ocean);

  // Graticule (méridiens / parallèles) fin et discret.
  const graticulePositions: number[] = [];
  const graticuleR = GLOBE_RADIUS + 0.25;
  for (let lon = -180; lon < 180; lon += 20) {
    for (let lat = -80; lat < 80; lat += 4) {
      const a = llToVec(lon, lat, graticuleR);
      const b = llToVec(lon, lat + 4, graticuleR);
      graticulePositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  for (let lat = -60; lat <= 60; lat += 20) {
    for (let lon = -180; lon < 180; lon += 5) {
      const a = llToVec(lon, lat, graticuleR);
      const b = llToVec(lon + 5, lat, graticuleR);
      graticulePositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  const graticuleGeo = new THREE.BufferGeometry();
  graticuleGeo.setAttribute("position", new THREE.Float32BufferAttribute(graticulePositions, 3));
  const graticule = new THREE.LineSegments(
    graticuleGeo,
    new THREE.LineBasicMaterial({ color: 0x7db6ff, transparent: true, opacity: 0.17, depthWrite: false })
  );
  globeGroup.add(graticule);

  // Marqueurs des grandes villes + arcs de données.
  const markerPositions: number[] = [];
  const markerColors: number[] = [];
  const cyan = new THREE.Color(0x7dd3fc);
  const gold = new THREE.Color(0xfff0c2);
  CITY_MARKERS.forEach((city, index) => {
    const p = llToVec(city.lon, city.lat, LAND_RADIUS + 0.9);
    markerPositions.push(p.x, p.y, p.z);
    const c = index % 2 === 0 ? gold : cyan;
    markerColors.push(c.r, c.g, c.b);
  });
  const markerGeo = new THREE.BufferGeometry();
  markerGeo.setAttribute("position", new THREE.Float32BufferAttribute(markerPositions, 3));
  markerGeo.setAttribute("color", new THREE.Float32BufferAttribute(markerColors, 3));
  const markers = new THREE.Points(
    markerGeo,
    new THREE.PointsMaterial({
      size: 4.4,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      map: radialGlowTexture([
        [0, "rgba(255,255,255,1)"],
        [0.35, "rgba(255,255,255,0.85)"],
        [1, "rgba(255,255,255,0)"],
      ], 64),
      alphaTest: 0.02,
    })
  );
  globeGroup.add(markers);

  const arcCurves: THREE.QuadraticBezierCurve3[] = [];
  const arcMaterial = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (const [fromIndex, toIndex] of ARC_PAIRS) {
    const from = CITY_MARKERS[fromIndex];
    const to = CITY_MARKERS[toIndex];
    const start = llToVec(from.lon, from.lat, LAND_RADIUS + 0.6);
    const end = llToVec(to.lon, to.lat, LAND_RADIUS + 0.6);
    const angle = start.angleTo(end);
    const lift = 8 + (angle / Math.PI) * 26;
    const mid = start.clone().add(end).normalize().multiplyScalar(LAND_RADIUS + lift);
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    arcCurves.push(curve);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.32, 6, false), arcMaterial);
    globeGroup.add(tube);
  }

  // Impulsions lumineuses circulant sur les arcs.
  const pulsesPerArc = 2;
  const pulseCount = arcCurves.length * pulsesPerArc;
  const pulsePositions = new Float32Array(pulseCount * 3);
  const pulseColors = new Float32Array(pulseCount * 3);
  const pulseOffsets = new Float32Array(pulseCount);
  const pulseArcIndex = new Int16Array(pulseCount);
  for (let i = 0; i < pulseCount; i++) {
    pulseArcIndex[i] = Math.floor(i / pulsesPerArc);
    pulseOffsets[i] = (i % pulsesPerArc) / pulsesPerArc;
    const c = cyan.clone().lerp(gold, (i % 3) / 2);
    pulseColors[i * 3] = c.r;
    pulseColors[i * 3 + 1] = c.g;
    pulseColors[i * 3 + 2] = c.b;
  }
  const pulseGeo = new THREE.BufferGeometry();
  pulseGeo.setAttribute("position", new THREE.BufferAttribute(pulsePositions, 3));
  pulseGeo.setAttribute("color", new THREE.BufferAttribute(pulseColors, 3));
  const pulses = new THREE.Points(
    pulseGeo,
    new THREE.PointsMaterial({
      size: 3.8,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  globeGroup.add(pulses);

  // --- Chargement du GeoJSON & drapé du continent ----------------------------
  let disposed = false;
  fetch("/data/africa.geojson")
    .then((response) => (response.ok ? response.json() : null))
    .then((geo: { features?: AfricaFeature[] } | null) => {
      if (disposed || !geo?.features?.length) return;
      const texture = buildAfricaTexture(geo.features);
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const landMaterial = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        alphaTest: 0.02,
      });
      const land = new THREE.Mesh(new THREE.SphereGeometry(LAND_RADIUS, 96, 64), landMaterial);
      land.renderOrder = 1;
      globeGroup.add(land);
      markers.renderOrder = 2;
      pulses.renderOrder = 3;
      if (reduceMotion) renderer.render(scene, camera);
    })
    .catch((error) => {
      console.warn("Carte d'Afrique 3D indisponible", error);
    });

  // --- Interaction : glisser pour faire tourner, relâcher avec inertie -------
  let isDragging = false;
  let dragPointerId: number | null = null;
  let lastPointer = { x: 0, y: 0 };
  let spinVelocity = 0;
  let tiltTarget = 0;
  let tiltCurrent = 0;

  const onPointerDown = (event: PointerEvent) => {
    isDragging = true;
    dragPointerId = event.pointerId;
    lastPointer = { x: event.clientX, y: event.clientY };
    spinVelocity = 0;
    try {
      container.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!isDragging || event.pointerId !== dragPointerId) return;
    const deltaX = event.clientX - lastPointer.x;
    const deltaY = event.clientY - lastPointer.y;
    lastPointer = { x: event.clientX, y: event.clientY };
    globeGroup.rotation.y += deltaX * 0.0065;
    spinVelocity = deltaX * 0.0065;
    tiltTarget = THREE.MathUtils.clamp(tiltTarget + deltaY * 0.003, -0.4, 0.4);
  };
  const onPointerUp = (event: PointerEvent) => {
    if (event.pointerId !== dragPointerId) return;
    isDragging = false;
    dragPointerId = null;
    try {
      container.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };
  const onPointerLeave = () => {
    if (!isDragging) tiltTarget = 0;
  };

  container.addEventListener("pointerdown", onPointerDown);
  container.addEventListener("pointermove", onPointerMove);
  container.addEventListener("pointerup", onPointerUp);
  container.addEventListener("pointercancel", onPointerUp);
  container.addEventListener("pointerleave", onPointerLeave);

  // --- Redimensionnement -----------------------------------------------------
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

  // --- Boucle d'animation ----------------------------------------------------
  let rafId = 0;
  let lastTime = performance.now();
  let elapsed = 0;
  // Rotation rapide : un tour complet en ~2,9 s (2,2 rad/s).
  const baseSpin = 2.2;

  const animate = (now: number) => {
    rafId = requestAnimationFrame(animate);
    const delta = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += delta;

    if (!isDragging) {
      spinVelocity *= Math.pow(0.9, delta * 60);
      globeGroup.rotation.y += (baseSpin + spinVelocity * 60) * delta;
      // Retour progressif d'une inclinaison laissée par un glissement vertical.
      if (tiltTarget !== 0) tiltTarget *= Math.pow(0.95, delta * 60);
    }
    tiltCurrent += (tiltTarget - tiltCurrent) * Math.min(1, delta * 6);
    tiltGroup.rotation.x = 0.08 + tiltCurrent;
    tiltGroup.rotation.z = -0.3 + Math.sin(elapsed * 0.8) * 0.035;

    // Anneaux orbitaux contre-rotatifs (rotation rapide) et respiration du halo.
    ringA.rotation.z = 0.18 + elapsed * 1.0;
    ringB.rotation.z = -0.35 - elapsed * 0.72;
    ringC.rotation.z = 0.5 + elapsed * 1.5;
    ringB.rotation.x = Math.PI / 2 - (0.3 + Math.sin(elapsed * 0.3) * 0.05);
    atmoHalo.material.opacity = 0.85 + Math.sin(elapsed * 0.8) * 0.12;
    warmHalo.material.opacity = 0.8 + Math.cos(elapsed * 0.9) * 0.16;

    // Marqueurs : léger battement de taille.
    (markers.material as THREE.PointsMaterial).size = 4.4 + Math.sin(elapsed * 2.1) * 0.5;

    // Impulsions le long des arcs.
    const attr = pulseGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pulseCount; i++) {
      const curve = arcCurves[pulseArcIndex[i]];
      if (!curve) continue;
      const t = (((pulseOffsets[i] + elapsed * 1.2) % 1) + 1) % 1;
      const point = curve.getPoint(t);
      attr.setXYZ(i, point.x, point.y, point.z);
    }
    attr.needsUpdate = true;

    renderer.render(scene, camera);
  };

  if (reduceMotion) {
    // Image fixe bien cadrée pour les utilisateurs qui demandent moins de mouvement.
    renderer.render(scene, camera);
  } else {
    rafId = requestAnimationFrame(animate);
  }

  return () => {
    disposed = true;
    if (!reduceMotion) cancelAnimationFrame(rafId);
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
