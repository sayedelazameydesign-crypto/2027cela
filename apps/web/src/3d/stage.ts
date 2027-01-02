// 3D garment preview stage (docs/3d-roadmap.md, phases 0-1).
//
// This module is the heavy part of the preview (Three.js). It is loaded by
// studio-ui.ts through a dynamic import, so pages that never open the
// preview never download it. Garments are built procedurally (lathed
// torsos, collar/hood tori, sleeve cylinders) — no model files, no
// Draco/KTX2, and therefore no WASM: the strict CSP in public/_headers
// needs no exception, and no request leaves the origin.
//
// The print artwork is a canvas texture generated in code (halftone dots +
// the shop name), applied to curved patches that hug the garment: front,
// back (texture flipped so the words read correctly), left chest, and the
// right sleeve. Technique presets only change material properties
// (roughness, opacity, a small forward lift, and a bump map for the raised
// techniques) — illustrative approximations, and the pages say so.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export type TechniqueId =
  'screen' | 'foam' | 'rubber' | 'waterbased' | 'plastisol' | 'vinyl' | 'dtf' | 'dtg';
export type GarmentId = 'tshirt' | 'hoodie' | 'tank' | 'kids';
export type PrintPositionId = 'front' | 'back' | 'chest' | 'sleeve';

export interface StudioHandle {
  setGarment(id: GarmentId): void;
  setGarmentColor(hex: number): void;
  setTechnique(id: TechniqueId): void;
  setPosition(id: PrintPositionId): void;
  setPrintScale(scale: number): void;
  /** Rotate to the front (back=false) or the back of the garment. */
  setView(back: boolean): void;
  /** Current Y rotation target in radians, for the screen-reader state. */
  getRotationY(): number;
  /** Render one frame and return it as a PNG blob made entirely locally. */
  exportPng(): Promise<Blob | null>;
  destroy(): void;
}

export interface StageOptions {
  garment: GarmentId;
  color: number;
  technique: TechniqueId;
  position: PrintPositionId;
  printScale: number;
  reducedMotion: boolean;
  onRotate?: (rotationY: number) => void;
}

interface TechniquePreset {
  roughness: number;
  opacity: number;
  lift: number;
  bump: number;
}

const TECHNIQUES: Record<TechniqueId, TechniquePreset> = {
  screen: { roughness: 0.62, opacity: 1, lift: 0.004, bump: 0.004 },
  foam: { roughness: 0.95, opacity: 1, lift: 0.02, bump: 0.03 },
  rubber: { roughness: 0.72, opacity: 1, lift: 0.012, bump: 0.018 },
  waterbased: { roughness: 0.85, opacity: 0.82, lift: 0.002, bump: 0.002 },
  plastisol: { roughness: 0.38, opacity: 1, lift: 0.006, bump: 0.006 },
  vinyl: { roughness: 0.18, opacity: 1, lift: 0.008, bump: 0.002 },
  dtf: { roughness: 0.5, opacity: 1, lift: 0.005, bump: 0.004 },
  dtg: { roughness: 0.88, opacity: 0.9, lift: 0.002, bump: 0.002 },
};

const PRINT_BASE_LIFT = 0.012;
const SQUASH = 0.46;

/** Sample artwork drawn on a transparent canvas: halftone dots + wordmark. */
function makePrintTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Halftone dot burst behind the wordmark (the shop's signature motif).
  const cx = 450;
  const cy = 400;
  for (let row = 0; row < 15; row += 1) {
    for (let col = 0; col < 15; col += 1) {
      const x = 150 + col * 43;
      const y = 110 + row * 43;
      const dist = Math.hypot(x - cx, y - cy);
      const radius = Math.max(0, 17 * (1 - dist / 430));
      if (radius <= 0.4) continue;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#b94e00';
      ctx.fill();
    }
  }

  // Ring around the dots.
  ctx.beginPath();
  ctx.arc(cx, cy, 300, 0, Math.PI * 2);
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#0b6e4f';
  ctx.stroke();

  // Wordmark with a paper-white halo so it reads on light and dark cloth.
  ctx.textAlign = 'center';
  ctx.lineWidth = 18;
  ctx.strokeStyle = '#f7f4ec';
  ctx.fillStyle = '#0b1613';
  ctx.font = '800 118px "Space Grotesk Variable", system-ui, sans-serif';
  ctx.strokeText('CELIA', cx, 800);
  ctx.fillText('CELIA', cx, 800);
  ctx.font = '800 84px "Space Grotesk Variable", system-ui, sans-serif';
  ctx.strokeText('PRINT', cx, 902);
  ctx.fillText('PRINT', cx, 902);
  ctx.lineWidth = 8;
  ctx.font = '600 40px "Space Grotesk Variable", system-ui, sans-serif';
  ctx.strokeText('C A I R O', cx, 972);
  ctx.fillText('C A I R O', cx, 972);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

interface PatchSpec {
  radiusTop: number;
  radiusBottom: number;
  height: number;
  y: number;
}

interface BuiltGarment {
  group: THREE.Group;
  patches: Record<PrintPositionId, THREE.Mesh | null>;
}

interface GarmentKit {
  fabric: THREE.MeshStandardMaterial;
  frontTex: THREE.Texture;
  backTex: THREE.Texture;
  patchMaterials: THREE.MeshStandardMaterial[];
}

function latheTorso(profile: [number, number][], squash = SQUASH): THREE.BufferGeometry {
  const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo: THREE.BufferGeometry = mergeVertices(new THREE.LatheGeometry(points, 56));
  geo.scale(1, 1, squash);
  geo.computeVertexNormals();
  return geo;
}

function patchMaterial(kit: GarmentKit, flipped: boolean): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: flipped ? kit.backTex : kit.frontTex,
    transparent: true,
    roughness: 0.6,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  kit.patchMaterials.push(material);
  return material;
}

/** Curved chest/back patch hugging a lathed torso (front theta 0 = +Z). */
function torsoPatch(
  kit: GarmentKit,
  spec: PatchSpec,
  thetaStart: number,
  thetaLength: number,
  flipped: boolean,
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(
    spec.radiusTop,
    spec.radiusBottom,
    spec.height,
    32,
    1,
    true,
    thetaStart,
    thetaLength,
  );
  geo.scale(1, 1, SQUASH);
  const mesh = new THREE.Mesh(geo, patchMaterial(kit, flipped));
  mesh.position.set(0, spec.y, PRINT_BASE_LIFT);
  return mesh;
}

/**
 * Patch wrapped around the front of the right sleeve. The sleeve mesh is a
 * cylinder rotated around Z by `angle` at `center`; the patch is coaxial
 * with it, nudged toward the cuff, so the two stay registered at any size.
 */
function sleevePatch(
  kit: GarmentKit,
  center: [number, number],
  angle: number,
  radius: number,
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(radius, radius + 0.008, 0.34, 24, 1, true, -0.8, 1.6);
  geo.scale(1, 1, 0.55);
  const mesh = new THREE.Mesh(geo, patchMaterial(kit, false));
  // Local -Y (toward the cuff) maps to (sin(angle), -cos(angle)) after rotZ.
  mesh.position.set(
    center[0] + Math.sin(angle) * 0.16,
    center[1] - Math.cos(angle) * 0.16,
    PRINT_BASE_LIFT,
  );
  mesh.rotation.z = angle;
  return mesh;
}

function addSleeve(
  group: THREE.Group,
  fabric: THREE.Material,
  side: number,
  center: [number, number],
  angle: number,
  radiusTop: number,
  radiusBottom: number,
  length: number,
): void {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, 32, 1, true);
  geo.scale(1, 1, 0.55);
  const sleeve = new THREE.Mesh(geo, fabric);
  sleeve.position.set(side * center[0], center[1], 0);
  sleeve.rotation.z = angle * side;
  sleeve.castShadow = true;
  group.add(sleeve);
}

function shadowed(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true;
  return mesh;
}

function buildTee(kit: GarmentKit): BuiltGarment {
  const group = new THREE.Group();
  const profile: [number, number][] = [
    [0.001, -1.18],
    [0.62, -1.16],
    [0.7, -1.05],
    [0.72, -0.4],
    [0.73, 0.3],
    [0.7, 0.82],
    [0.62, 1.02],
    [0.42, 1.12],
    [0.3, 1.14],
    [0.28, 1.04],
  ];
  group.add(shadowed(new THREE.Mesh(latheTorso(profile), kit.fabric)));

  const collarGeo = new THREE.TorusGeometry(0.295, 0.042, 12, 40);
  collarGeo.rotateX(Math.PI / 2);
  collarGeo.scale(1, 1, SQUASH);
  const collar = shadowed(new THREE.Mesh(collarGeo, kit.fabric));
  collar.position.y = 1.13;
  group.add(collar);

  addSleeve(group, kit.fabric, -1, [0.86, 0.8], 0.95, 0.24, 0.285, 0.82);
  addSleeve(group, kit.fabric, 1, [0.86, 0.8], 0.95, 0.24, 0.285, 0.82);

  const frontSpec: PatchSpec = { radiusTop: 0.745, radiusBottom: 0.752, height: 1.08, y: 0.28 };
  const front = torsoPatch(kit, frontSpec, -0.64, 1.28, false);
  const back = torsoPatch(kit, frontSpec, Math.PI - 0.64, 1.28, true);
  const chest = torsoPatch(
    kit,
    { radiusTop: 0.738, radiusBottom: 0.742, height: 0.4, y: 0.66 },
    0.16,
    0.52,
    false,
  );
  const sleeve = sleevePatch(kit, [0.86, 0.8], 0.95, 0.27);
  group.add(front, back, chest, sleeve);
  return { group, patches: { front, back, chest, sleeve } };
}

function buildHoodie(kit: GarmentKit): BuiltGarment {
  const group = new THREE.Group();
  const profile: [number, number][] = [
    [0.001, -1.22],
    [0.64, -1.2],
    [0.72, -1.05],
    [0.74, -0.3],
    [0.74, 0.35],
    [0.71, 0.85],
    [0.64, 1.05],
    [0.46, 1.14],
    [0.34, 1.16],
    [0.32, 1.06],
  ];
  group.add(shadowed(new THREE.Mesh(latheTorso(profile), kit.fabric)));

  // Hood resting behind the neck: a squashed sphere lump plus a roll torus.
  const hoodLump = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.36, 28, 20), kit.fabric));
  hoodLump.scale.set(1.15, 0.78, 0.62);
  hoodLump.position.set(0, 1.06, -0.26);
  group.add(hoodLump);
  const rollGeo = new THREE.TorusGeometry(0.33, 0.085, 14, 40);
  rollGeo.rotateX(Math.PI / 2);
  rollGeo.scale(1, 1, 0.62);
  const roll = shadowed(new THREE.Mesh(rollGeo, kit.fabric));
  roll.position.set(0, 1.15, -0.05);
  group.add(roll);

  addSleeve(group, kit.fabric, -1, [0.8, 0.58], 0.55, 0.235, 0.2, 1.05);
  addSleeve(group, kit.fabric, 1, [0.8, 0.58], 0.55, 0.235, 0.2, 1.05);

  // Kangaroo pocket: a fabric patch hugging the lower front.
  const pocketGeo = new THREE.CylinderGeometry(0.748, 0.765, 0.42, 28, 1, true, -0.5, 1.0);
  pocketGeo.scale(1, 1, SQUASH);
  const pocket = shadowed(new THREE.Mesh(pocketGeo, kit.fabric));
  pocket.position.y = -0.68;
  group.add(pocket);

  // Drawstrings hanging from the neck.
  for (const side of [-1, 1]) {
    const stringGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8);
    const drawstring = new THREE.Mesh(stringGeo, kit.fabric);
    drawstring.position.set(side * 0.1, 0.9, 0.3);
    drawstring.rotation.x = 0.14;
    drawstring.rotation.z = side * 0.08;
    group.add(drawstring);
  }

  const frontSpec: PatchSpec = { radiusTop: 0.755, radiusBottom: 0.765, height: 1.02, y: 0.3 };
  const front = torsoPatch(kit, frontSpec, -0.64, 1.28, false);
  const back = torsoPatch(kit, frontSpec, Math.PI - 0.64, 1.28, true);
  const chest = torsoPatch(
    kit,
    { radiusTop: 0.75, radiusBottom: 0.755, height: 0.4, y: 0.68 },
    0.16,
    0.52,
    false,
  );
  const sleeve = sleevePatch(kit, [0.8, 0.58], 0.55, 0.245);
  group.add(front, back, chest, sleeve);
  return { group, patches: { front, back, chest, sleeve } };
}

function buildTank(kit: GarmentKit): BuiltGarment {
  const group = new THREE.Group();
  const profile: [number, number][] = [
    [0.001, -1.18],
    [0.62, -1.16],
    [0.69, -1.0],
    [0.71, -0.3],
    [0.7, 0.35],
    [0.65, 0.8],
    [0.54, 1.0],
    [0.42, 1.07],
    [0.4, 0.99],
  ];
  group.add(shadowed(new THREE.Mesh(latheTorso(profile), kit.fabric)));

  const bindingGeo = new THREE.TorusGeometry(0.41, 0.032, 12, 44);
  bindingGeo.rotateX(Math.PI / 2);
  bindingGeo.scale(1, 1, SQUASH);
  const binding = shadowed(new THREE.Mesh(bindingGeo, kit.fabric));
  binding.position.y = 1.06;
  group.add(binding);

  const frontSpec: PatchSpec = { radiusTop: 0.72, radiusBottom: 0.732, height: 1.05, y: 0.22 };
  const front = torsoPatch(kit, frontSpec, -0.64, 1.28, false);
  const back = torsoPatch(kit, frontSpec, Math.PI - 0.64, 1.28, true);
  const chest = torsoPatch(
    kit,
    { radiusTop: 0.7, radiusBottom: 0.705, height: 0.38, y: 0.6 },
    0.16,
    0.5,
    false,
  );
  group.add(front, back, chest);
  // A tank top has no sleeves: the sleeve position falls back to the front.
  return { group, patches: { front, back, chest, sleeve: null } };
}

function buildKidsShorts(fabric: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const hip = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), fabric));
  hip.scale.set(0.56, 0.36, 0.31);
  group.add(hip);

  const waistGeo = new THREE.TorusGeometry(0.5, 0.055, 12, 40);
  waistGeo.rotateX(Math.PI / 2);
  waistGeo.scale(1, 1, 0.56);
  const waistband = shadowed(new THREE.Mesh(waistGeo, fabric));
  waistband.position.y = 0.3;
  group.add(waistband);

  for (const side of [-1, 1]) {
    const legGeo = new THREE.CylinderGeometry(0.2, 0.24, 0.52, 28, 1, true);
    legGeo.scale(1, 1, 0.55);
    const leg = shadowed(new THREE.Mesh(legGeo, fabric));
    leg.position.set(side * 0.26, -0.3, 0);
    leg.rotation.z = side * -0.1;
    group.add(leg);
  }
  return group;
}

function buildKids(kit: GarmentKit): BuiltGarment {
  const group = new THREE.Group();
  const tee = buildTee(kit);
  tee.group.scale.setScalar(0.72);
  tee.group.position.y = 0.4;
  group.add(tee.group);

  const shorts = buildKidsShorts(kit.fabric);
  shorts.position.y = -0.64;
  group.add(shorts);
  return { group, patches: tee.patches };
}

const BUILDERS: Record<GarmentId, (kit: GarmentKit) => BuiltGarment> = {
  tshirt: buildTee,
  hoodie: buildHoodie,
  tank: buildTank,
  kids: buildKids,
};

export function initStudio(container: HTMLElement, opts: StageOptions): StudioHandle {
  const probe = document.createElement('canvas');
  if (!probe.getContext('webgl2') && !probe.getContext('webgl')) {
    throw new Error('WebGL unavailable');
  }

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'studio-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 4 / 3, 0.1, 50);
  camera.position.set(0, 0.25, 5.4);
  camera.lookAt(0, 0.05, 0);

  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x2e4239, 0.95));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(2.4, 3.2, 3.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfeee6, 0.45);
  fill.position.set(-3, 1.2, -2.4);
  scene.add(fill);

  const fabric = new THREE.MeshStandardMaterial({
    color: opts.color,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const frontTex = makePrintTexture();
  // The back patch views the cylinder from behind; flipping U keeps the
  // artwork reading correctly instead of mirror-reversed.
  const backTex = frontTex.clone();
  backTex.wrapS = THREE.RepeatWrapping;
  backTex.repeat.x = -1;
  backTex.needsUpdate = true;

  const kit: GarmentKit = { fabric, frontTex, backTex, patchMaterials: [] };
  const rig = new THREE.Group();
  scene.add(rig);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.ShadowMaterial({ opacity: 0.16 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.3;
  ground.receiveShadow = true;
  scene.add(ground);

  const built = new Map<GarmentId, BuiltGarment>();
  let currentGarment: GarmentId = opts.garment;
  let currentPosition: PrintPositionId = opts.position;
  const scales: Record<PrintPositionId, number> = {
    front: opts.printScale,
    back: opts.printScale,
    chest: 1,
    sleeve: 1,
  };

  const applyTechnique = (id: TechniqueId): void => {
    const preset = TECHNIQUES[id];
    for (const material of kit.patchMaterials) {
      material.roughness = preset.roughness;
      material.opacity = preset.opacity;
      material.bumpMap = preset.bump > 0.004 ? frontTex : null;
      material.bumpScale = preset.bump;
      material.needsUpdate = true;
    }
    // The forward lift is encoded in each patch's Z position; pump it by
    // storing the base offset on the mesh userData at build time.
    for (const garment of built.values()) {
      for (const patch of Object.values(garment.patches)) {
        if (patch) patch.position.z = PRINT_BASE_LIFT + preset.lift;
      }
    }
  };

  const applyPositionAndScales = (): void => {
    const garment = built.get(currentGarment);
    if (!garment) return;
    const effective: PrintPositionId = garment.patches[currentPosition] ? currentPosition : 'front';
    for (const [id, patch] of Object.entries(garment.patches) as [
      PrintPositionId,
      THREE.Mesh | null,
    ][]) {
      if (!patch) continue;
      patch.visible = id === effective;
      const s = scales[id];
      patch.scale.set(s, s, 1);
    }
  };

  const showGarment = (id: GarmentId): void => {
    let garment = built.get(id);
    if (!garment) {
      garment = BUILDERS[id](kit);
      garment.group.visible = false;
      built.set(id, garment);
      rig.add(garment.group);
      applyTechnique(currentTechnique);
    }
    for (const g of built.values()) g.group.visible = g === garment;
    currentGarment = id;
    applyPositionAndScales();
  };

  let currentTechnique: TechniqueId = opts.technique;
  showGarment(opts.garment);
  applyTechnique(opts.technique);

  // Rotation state: pointer drag, arrow keys, and front/back buttons all
  // write targets; the render loop damps toward them (or snaps when the
  // visitor prefers reduced motion). Nothing rotates on its own.
  let targetY = 0;
  let targetX = 0.04;
  rig.rotation.set(targetX, targetY, 0);

  const setView = (back: boolean): void => {
    const turns = Math.round(targetY / (Math.PI * 2));
    targetY = back ? turns * Math.PI * 2 + Math.PI : turns * Math.PI * 2;
    opts.onRotate?.(targetY);
  };

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const onPointerDown = (e: PointerEvent): void => {
    container.focus({ preventScroll: true });
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    container.setPointerCapture(e.pointerId);
    container.classList.add('is-dragging');
  };
  const onPointerMove = (e: PointerEvent): void => {
    if (!dragging) return;
    targetY += (e.clientX - lastX) * 0.0085;
    targetX = THREE.MathUtils.clamp(targetX + (e.clientY - lastY) * 0.004, -0.32, 0.42);
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const endDrag = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    container.classList.remove('is-dragging');
    try {
      container.releasePointerCapture(e.pointerId);
    } catch {
      // Capture already released (e.g. pointercancel) — nothing to do.
    }
    opts.onRotate?.(targetY);
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    const step = 0.16;
    if (e.key === 'ArrowRight') targetY -= step;
    else if (e.key === 'ArrowLeft') targetY += step;
    else if (e.key === 'ArrowUp') targetX = THREE.MathUtils.clamp(targetX - 0.06, -0.32, 0.42);
    else if (e.key === 'ArrowDown') targetX = THREE.MathUtils.clamp(targetX + 0.06, -0.32, 0.42);
    else return;
    e.preventDefault();
    opts.onRotate?.(targetY);
  };
  container.addEventListener('pointerdown', onPointerDown);
  container.addEventListener('pointermove', onPointerMove);
  container.addEventListener('pointerup', endDrag);
  container.addEventListener('pointercancel', endDrag);
  container.addEventListener('keydown', onKeyDown);

  const resize = (): void => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  let visible = true;
  const io = new IntersectionObserver(
    (entries) => {
      visible = entries[0]?.isIntersecting ?? true;
    },
    { threshold: 0.05 },
  );
  io.observe(container);

  let raf = 0;
  let destroyed = false;
  const loop = (): void => {
    if (destroyed) return;
    raf = requestAnimationFrame(loop);
    if (!visible) return;
    const ease = opts.reducedMotion ? 1 : 0.14;
    rig.rotation.y += (targetY - rig.rotation.y) * ease;
    rig.rotation.x += (targetX - rig.rotation.x) * ease;
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);

  return {
    setGarment(id): void {
      showGarment(id);
    },
    setGarmentColor(hex): void {
      fabric.color.setHex(hex);
    },
    setTechnique(id): void {
      currentTechnique = id;
      applyTechnique(id);
    },
    setPosition(id): void {
      currentPosition = id;
      applyPositionAndScales();
    },
    setPrintScale(scale): void {
      scales[currentPosition] = scale;
      applyPositionAndScales();
    },
    setView,
    getRotationY(): number {
      return targetY;
    },
    exportPng(): Promise<Blob | null> {
      renderer.render(scene, camera);
      return new Promise((resolve) => {
        renderer.domElement.toBlob((blob) => resolve(blob), 'image/png');
      });
    },
    destroy(): void {
      destroyed = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      resizeObserver.disconnect();
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', endDrag);
      container.removeEventListener('pointercancel', endDrag);
      container.removeEventListener('keydown', onKeyDown);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mat = obj.material as THREE.Material | THREE.Material[];
          (Array.isArray(mat) ? mat : [mat]).forEach((m) => m.dispose());
        }
      });
      frontTex.dispose();
      backTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
