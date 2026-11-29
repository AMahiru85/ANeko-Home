import { getProjectVideoSource, PROJECTS } from '../data/projects';

const ASSET_TIMEOUT_MS = 120_000;
const previewUrls = new Map<string, string>();

async function fetchAsset(path: string, signal?: AbortSignal) {
  const response = await fetch(path, { signal });
  if (!response.ok || response.status === 206) throw new Error(`Could not download ${path}`);
  return response;
}

async function fetchPlaneModel() {
  const response = await fetchAsset('/3d/models/plane.glb');
  return response.arrayBuffer();
}

let globeAssets: ReturnType<typeof downloadGlobeAssets> | undefined;

function downloadGlobeAssets() {
  return Promise.all([import('three'), import('three/addons/loaders/GLTFLoader.js'), fetchPlaneModel()]);
}

export function loadGlobeAssets() {
  return globeAssets ??= downloadGlobeAssets().catch(error => {
    globeAssets = undefined;
    throw error;
  });
}

export function getPreloadedPreviewUrl(source: string) {
  return previewUrls.get(source);
}

function waitForPageLoad() {
  if (document.readyState === 'complete') return Promise.resolve();
  return new Promise<void>(resolve => window.addEventListener('load', () => resolve(), { once: true }));
}

function waitForHomeIslands(signal: AbortSignal) {
  const pending = [...document.querySelectorAll('astro-island[client="load"][ssr]')];
  return Promise.all(pending.map(island => new Promise<void>((resolve, reject) => {
    island.addEventListener('astro:hydrate', () => resolve(), { once: true, signal });
    island.addEventListener('astro:hydration-error', () => reject(new Error('Home component could not load')), {
      once: true,
      signal,
    });
  })));
}

async function downloadPreviews(signal: AbortSignal) {
  const mobileQuery = matchMedia('(max-width: 768px)');
  let isMobile: boolean;
  do {
    isMobile = mobileQuery.matches;
    const sources = PROJECTS.map(project => getProjectVideoSource(project, isMobile));
    await Promise.all(sources.map(async source => {
      if (previewUrls.has(source)) return;
      const response = await fetchAsset(source, signal);
      const video = await response.blob();
      signal.throwIfAborted();
      previewUrls.set(source, URL.createObjectURL(video));
    }));
  } while (mobileQuery.matches !== isMobile);
}

export async function loadHomeAssets(signal: AbortSignal) {
  const assetController = new AbortController();
  const assetSignal = AbortSignal.any([signal, assetController.signal]);
  const timeout = window.setTimeout(() => assetController.abort(), ASSET_TIMEOUT_MS);
  let onAbort: () => void = () => {};

  try {
    const abort = new Promise<never>((_, reject) => {
      onAbort = () => reject(assetSignal.reason);
      if (assetSignal.aborted) onAbort();
      else assetSignal.addEventListener('abort', onAbort, { once: true });
    });
    await Promise.race([
      Promise.all([
        downloadPreviews(assetSignal),
        waitForPageLoad(),
        waitForHomeIslands(assetSignal),
        document.fonts.load('16px "Suisse Intl"'),
        loadGlobeAssets(),
      ]),
      abort,
    ]);
  } finally {
    assetSignal.removeEventListener('abort', onAbort);
    assetController.abort();
    window.clearTimeout(timeout);
  }
}
