// Shared 3D studio controller (docs/3d-roadmap.md, phases 0-1), used by the
// experimental preview pages and the custom t-shirt page.
//
// This module is deliberately light: it wires the HTML controls and only
// downloads Three.js (stage.ts) when the visitor asks for the 3D preview.
// Until then the stage shows a still poster photo, and if WebGL is missing
// or the load fails, the poster and the quote flow remain fully usable.
// No state is stored, nothing is uploaded: the exported PNG is created in
// the browser and downloaded locally.

import { initChrome } from '../chrome';
import { dictFor, t, type Dict, type Lang } from '../lib/i18n';
import type { GarmentId, PrintPositionId, StudioHandle, TechniqueId } from './stage';

initChrome();

const lang: Lang = document.documentElement.lang.startsWith('ar') ? 'ar' : 'en';
const dict: Dict = dictFor(lang);

const GARMENT_COLORS: Record<string, number> = {
  paper: 0xf3efe2,
  ink: 0x1a2420,
  brand: 0x0b6e4f,
  accent: 0xb94e00,
  navy: 0x22364f,
};

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const stage = el<HTMLElement>('studio-stage');
const loadBtn = el<HTMLButtonElement>('studio-load');
const controls = el<HTMLFieldSetElement>('studio-controls');
const live = el<HTMLElement>('studio-live'); // .sr-only live region
const stateLine = el<HTMLElement>('studio-state');
const sizeInput = el<HTMLInputElement>('studio-size');
const techniqueInput = el<HTMLSelectElement>('studio-technique');
const garmentInput = document.getElementById('studio-garment') as HTMLSelectElement | null;
const positionInput = document.getElementById('studio-position') as HTMLSelectElement | null;
const exportBtn = el<HTMLButtonElement>('studio-export');
const frontBtn = el<HTMLButtonElement>('studio-front');
const backBtn = el<HTMLButtonElement>('studio-back');
const swatches = [...document.querySelectorAll<HTMLButtonElement>('.studio-swatch')];

let handle: StudioHandle | null = null;
let colorId = 'paper';
let techniqueId: TechniqueId = (techniqueInput.value as TechniqueId) || 'screen';
let garmentId: GarmentId = garmentInput ? (garmentInput.value as GarmentId) : 'tshirt';
let positionId: PrintPositionId = positionInput
  ? (positionInput.value as PrintPositionId)
  : 'front';
let showingBack = false;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function updateState(): void {
  stateLine.textContent = t(dict, 'studio.state', {
    garment: t(dict, `studio.garment.${garmentId}`),
    color: t(dict, `studio.color.${colorId}`),
    technique: t(dict, `technique.${techniqueId}`),
    position: t(dict, `studio.position.${positionId}`),
  });
  frontBtn.setAttribute('aria-pressed', String(!showingBack));
  backBtn.setAttribute('aria-pressed', String(showingBack));
}

function announce(key: string): void {
  live.textContent = t(dict, key);
}

swatches.forEach((btn) => {
  btn.addEventListener('click', () => {
    colorId = btn.dataset.color ?? colorId;
    swatches.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    handle?.setGarmentColor(GARMENT_COLORS[colorId] ?? GARMENT_COLORS.paper!);
    updateState();
  });
});

techniqueInput.addEventListener('change', () => {
  techniqueId = techniqueInput.value as TechniqueId;
  handle?.setTechnique(techniqueId);
  updateState();
});

garmentInput?.addEventListener('change', () => {
  garmentId = garmentInput.value as GarmentId;
  handle?.setGarment(garmentId);
  // A tank top has no sleeves: keep the chosen position selectable.
  const sleeveOption = positionInput?.querySelector<HTMLOptionElement>('option[value="sleeve"]');
  if (sleeveOption) sleeveOption.disabled = garmentId === 'tank';
  if (garmentId === 'tank' && positionId === 'sleeve' && positionInput) {
    positionId = 'front';
    positionInput.value = 'front';
    handle?.setPosition('front');
  }
  updateState();
});

positionInput?.addEventListener('change', () => {
  positionId = positionInput.value as PrintPositionId;
  handle?.setPosition(positionId);
  updateState();
});

sizeInput.addEventListener('input', () => {
  const value = Number(sizeInput.value);
  if (Number.isFinite(value)) handle?.setPrintScale(value / 100);
});

frontBtn.addEventListener('click', () => {
  showingBack = false;
  handle?.setView(false);
  updateState();
});

backBtn.addEventListener('click', () => {
  showingBack = true;
  handle?.setView(true);
  updateState();
});

exportBtn.addEventListener('click', () => {
  void (async () => {
    if (!handle) return;
    const blob = await handle.exportPng();
    if (!blob) {
      announce('studio.exportFailed');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'celia-print-3d-preview.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('studio.exported');
  })();
});

loadBtn.addEventListener('click', () => {
  void (async () => {
    loadBtn.disabled = true;
    loadBtn.textContent = t(dict, 'studio.loading');
    try {
      const mod = await import('./stage');
      handle = mod.initStudio(stage, {
        garment: garmentId,
        color: GARMENT_COLORS[colorId] ?? GARMENT_COLORS.paper!,
        technique: techniqueId,
        position: positionId,
        printScale: Number(sizeInput.value || 100) / 100,
        reducedMotion,
        onRotate: (rotationY) => {
          const quarter = Math.PI / 2;
          const normalized = ((rotationY % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const back = normalized > quarter && normalized < Math.PI * 2 - quarter;
          if (back !== showingBack) {
            showingBack = back;
            updateState();
          }
        },
      });
      stage.classList.add('is-live');
      controls.disabled = false;
      loadBtn.hidden = true;
      announce('studio.loaded');
      updateState();
    } catch {
      // No WebGL (or the chunk failed): the poster photo stays, the quote
      // flow stays, and the visitor can retry the load.
      loadBtn.disabled = false;
      loadBtn.textContent = t(dict, 'studio.load');
      announce('studio.failed');
    }
  })();
});

updateState();
