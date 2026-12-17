import * as THREE from "three";
import { webglPixelRatio } from "./render-mode";

/**
 * Globe 3D filaire monochrome — Brutalisme Suisse / Terminal Quant
 *
 * Zéro glow, zéro halo, zéro dégradé néon : sphère blanche opaque pour occulter
 * l'arrière-plan, graticule en #D8DCE3, contours du continent africain en #0D0F12,
 * et nœuds des grandes économies en bleu cobalt #0047FF au survol ou à la sélection.
 */

const DEG = Math.PI / 180;
const GLOBE_RADIUS = 74;
const LAND_RADIUS = GLOBE_RADIUS + 0.35;
const CAMERA_Z = 278;

type LonLat = [number, number];
type Ring = LonLat[];
type Polygon = Ring[];

interface AfricaFeature {
  properties?: Record<string, string>;
  geometry?: { type?: string; coordinates?: unknown };
}

interface GlobeNode {
  iso3: string;
  name: string;
  city: string;
  lon: number;
  lat: number;
  kpi: string;
}

const CITY_NODES: GlobeNode[] = [
  { iso3: "SEN", name: "Sénégal", city: "Dakar", lon: -17.45, lat: 14.69, kpi: "PIB +8,4 %" },
  { iso3: "MAR", name: "Maroc", city: "Casablanca", lon: -7.59, lat: 33.57, kpi: "152 Md US$" },
  { iso3: "NGA", name: "Nigeria", city: "Lagos", lon: 3.38, lat: 6.52, kpi: "291 Md US$" },
  { iso3: "COD", name: "RD Congo", city: "Kinshasa", lon: 15.27, lat: -4.44, kpi: "73 Md US$" },
  { iso3: "ETH", name: "Éthiopie", city: "Addis-Abeba", lon: 38.75, lat: 9.03, kpi: "164 Md US$" },
  { iso3: "KEN", name: "Kenya", city: "Nairobi", lon: 36.82, lat: -1.29, kpi: "116 Md US$" },
  { iso3: "ZAF", name: "Afrique du Sud", city: "Johannesburg", lon: 28.05, lat: -26.2, kpi: "400 Md US$" },
  { iso3: "EGY", name: "Égypte", city: "Le Caire", lon: 31.24, lat: 30.04, kpi: "380 Md US$" },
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

/**
 * Peint les frontières et contours de l'Afrique en monochrome net (#0D0F12)
 * sur texture équirectangulaire transparente, avec léger remplissage #F4F5F7.
 */
function buildAfricaWireframeTexture(features: AfricaFeature[]): THREE.CanvasTexture {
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

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;

  ctx.fillStyle = "#F4F5F7";
  for (const feature of features) {
    for (const polygon of featurePolygons(feature)) {
      tracePolygon(ctx, polygon);
      ctx.fill("evenodd");
    }
  }

  ctx.strokeStyle = "#0D0F12";
  ctx.lineWidth = 2.0;
  ctx.lineJoin = "miter";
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

  let width = container.clientWidth || 360;
  let height = container.clientHeight || 260;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 2000);
  camera.position.set(0, 0, CAMERA_Z);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setSize(width, height);
  renderer.setPixelRatio(webglPixelRatio());
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);

  // Technical node label overlay
  const hud = document.createElement("div");
  hud.className =
    "pointer-events-none absolute top-2.5 right-2.5 hidden border border-[#0D0F12] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#0D0F12]";
  container.appendChild(hud);

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // --- Axe incliné + globe ---------------------------------------------------
  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = -0.22;
  tiltGroup.rotation.x = 0.08;
  scene.add(tiltGroup);

  const globeGroup = new THREE.Group();
  // Oriente l'Afrique (≈ 20° E) face à la caméra au premier rendu.
  globeGroup.rotation.y = -1.92;
  tiltGroup.add(globeGroup);

  // Sphère blanche opaque pour occulter les méridiens arrière
  const coreSphere = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  globeGroup.add(coreSphere);

  // Cercle équatorial / contour extérieur net
  const rimRing = new THREE.LineLoop(
    (() => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * (GLOBE_RADIUS + 0.5), Math.sin(a) * (GLOBE_RADIUS + 0.5), 0));
      }
      return new THREE.BufferGeometry().setFromPoints(pts);
    })(),
    new THREE.LineBasicMaterial({ color: 0xd8dce3 })
  );
  scene.add(rimRing);

  // Graticule (méridiens / parallèles) en #D8DCE3
  const graticulePositions: number[] = [];
  const graticuleR = GLOBE_RADIUS + 0.15;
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
    new THREE.LineBasicMaterial({ color: 0xd8dce3 })
  );
  globeGroup.add(graticule);

  // Lignes de liaison inter-capitales en gris technique fin
  const arcMaterial = new THREE.LineBasicMaterial({ color: 0x0047ff, transparent: true, opacity: 0.35 });
  for (const [fromIndex, toIndex] of ARC_PAIRS) {
    const from = CITY_NODES[fromIndex];
    const to = CITY_NODES[toIndex];
    const start = llToVec(from.lon, from.lat, LAND_RADIUS + 0.4);
    const end = llToVec(to.lon, to.lat, LAND_RADIUS + 0.4);
    const angle = start.angleTo(end);
    const lift = 6 + (angle / Math.PI) * 18;
    const mid = start.clone().add(end).normalize().multiplyScalar(LAND_RADIUS + lift);
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const arcGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
    globeGroup.add(new THREE.Line(arcGeo, arcMaterial));
  }

  // Nœuds des grandes économies (interactifs au survol / clic)
  const nodeMeshes: THREE.Mesh[] = [];
  const nodeDefaultColor = 0x0d0f12;
  const nodeActiveColor = 0x0047ff;

  CITY_NODES.forEach((node, idx) => {
    const pos = llToVec(node.lon, node.lat, LAND_RADIUS + 1.0);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 2.6, 2.6),
      new THREE.MeshBasicMaterial({ color: idx === 2 ? nodeActiveColor : nodeDefaultColor })
    );
    mesh.position.copy(pos);
    mesh.userData = { node };
    globeGroup.add(mesh);
    nodeMeshes.push(mesh);
  });

  // --- Chargement du GeoJSON & drapé monochrome ----------------------------
  let disposed = false;
  fetch("/data/africa.geojson")
    .then((response) => (response.ok ? response.json() : null))
    .then((geo: { features?: AfricaFeature[] } | null) => {
      if (disposed || !geo?.features?.length) return;
      const texture = buildAfricaWireframeTexture(geo.features);
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      const land = new THREE.Mesh(
        new THREE.SphereGeometry(LAND_RADIUS, 64, 48),
        new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
          alphaTest: 0.02,
        })
      );
      land.renderOrder = 1;
      globeGroup.add(land);
      if (reduceMotion) renderer.render(scene, camera);
    })
    .catch((error) => {
      console.warn("Carte d'Afrique 3D indisponible", error);
    });

  // --- Raycasting survol / clic sur nœuds ----------------------------------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let activeIso: string | null = "NGA";

  const updateHud = (node: GlobeNode | null) => {
    if (!node) {
      hud.classList.add("hidden");
      return;
    }
    hud.innerHTML = `<span class="font-bold text-[#0047FF]">${node.iso3}</span> · ${node.name} <span class="text-[#4A505C]">(${node.kpi})</span>`;
    hud.classList.remove("hidden");
  };
  updateHud(CITY_NODES[2]);

  const highlightNode = (iso: string | null) => {
    activeIso = iso;
    nodeMeshes.forEach((m) => {
      const n = m.userData.node as GlobeNode;
      const isMatch = n.iso3 === activeIso;
      (m.material as THREE.MeshBasicMaterial).color.setHex(isMatch ? nodeActiveColor : nodeDefaultColor);
      m.scale.setScalar(isMatch ? 1.45 : 1);
    });
  };
  highlightNode("NGA");

  // --- Interaction : glisser pour faire tourner + clic nœud -----------------
  let isDragging = false;
  let dragMoved = false;
  let dragPointerId: number | null = null;
  let lastPointer = { x: 0, y: 0 };
  let spinVelocity = 0;
  let tiltTarget = 0;
  let tiltCurrent = 0;

  const pickNode = (clientX: number, clientY: number): GlobeNode | null => {
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(nodeMeshes, false);
    if (hits.length > 0) {
      return (hits[0].object.userData.node as GlobeNode) ?? null;
    }
    return null;
  };

  const onPointerDown = (event: PointerEvent) => {
    isDragging = true;
    dragMoved = false;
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
    if (!isDragging) {
      const hovered = pickNode(event.clientX, event.clientY);
      if (hovered) {
        container.style.cursor = "pointer";
        highlightNode(hovered.iso3);
        updateHud(hovered);
      } else {
        container.style.cursor = "grab";
      }
      return;
    }
    if (event.pointerId !== dragPointerId) return;
    const deltaX = event.clientX - lastPointer.x;
    const deltaY = event.clientY - lastPointer.y;
    if (Math.abs(deltaX) > 2 || Math.abs(deltaY) > 2) dragMoved = true;
    lastPointer = { x: event.clientX, y: event.clientY };
    globeGroup.rotation.y += deltaX * 0.0065;
    spinVelocity = deltaX * 0.0065;
    tiltTarget = THREE.MathUtils.clamp(tiltTarget + deltaY * 0.003, -0.35, 0.35);
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!isDragging || event.pointerId !== dragPointerId) return;
    isDragging = false;
    dragPointerId = null;
    try {
      container.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    if (!dragMoved) {
      const clicked = pickNode(event.clientX, event.clientY);
      if (clicked) {
        highlightNode(clicked.iso3);
        updateHud(clicked);
        const w = window as unknown as { __openCountry?: (iso: string) => void };
        if (w.__openCountry) w.__openCountry(clicked.iso3);
      }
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

  // --- Boucle d'animation fluide (rotation rapide) ---------------------------
  let rafId = 0;
  let lastTime = performance.now();
  const baseSpin = 2.6;

  const animate = (now: number) => {
    rafId = requestAnimationFrame(animate);
    const delta = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
    lastTime = now;

    if (!isDragging) {
      spinVelocity *= Math.pow(0.92, delta * 60);
      globeGroup.rotation.y += (baseSpin + spinVelocity * 60) * delta;
      if (tiltTarget !== 0) tiltTarget *= Math.pow(0.95, delta * 60);
    }
    tiltCurrent += (tiltTarget - tiltCurrent) * Math.min(1, delta * 6);
    tiltGroup.rotation.x = 0.08 + tiltCurrent;

    renderer.render(scene, camera);
  };

  if (reduceMotion) {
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
