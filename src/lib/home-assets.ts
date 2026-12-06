import { getProjectVideoSource, PROJECTS } from '../data/projects';
import { MOBILE_VIEWPORT_QUERY } from './media-queries';

const ASSET_TIMEOUT_MS = 120_000;
const PREVIEW_PROGRESS_WEIGHT = .8;
const previewObjectUrls = new Map<string, string>();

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
  return previewObjectUrls.get(source);
}

function waitForPageLoad(signal: AbortSignal) {
  if (document.readyState === 'complete') return Promise.resolve();
  return new Promise<void>(resolve => window.addEventListener('load', () => resolve(), { once: true, signal }));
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

function readPreview(response: Response, onProgress: (fraction: number) => void) {
  const totalBytes = Number(response.headers.get('Content-Length'));
  const encoding = response.headers.get('Content-Encoding');
  if (!response.body || !Number.isFinite(totalBytes) || totalBytes <= 0 || (encoding && encoding !== 'identity')) {
    return response.blob();
  }

  let receivedBytes = 0;
  const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      receivedBytes += chunk.byteLength;
      onProgress(Math.min(.99, receivedBytes / totalBytes));
      controller.enqueue(chunk);
    },
  }));
  return new Response(stream, {
    headers: { 'Content-Type': response.headers.get('Content-Type') ?? 'video/mp4' },
  }).blob();
}

async function downloadPreviews(signal: AbortSignal, onProgress: (fraction: number) => void) {
  const mobileQuery = matchMedia(MOBILE_VIEWPORT_QUERY);
  let isMobile: boolean;
  do {
    isMobile = mobileQuery.matches;
    const sources = PROJECTS.map(project => getProjectVideoSource(project, isMobile));
    const fractions = sources.map(() => 0);
    await Promise.all(sources.map(async (source, index) => {
      const report = (fraction: number) => {
        fractions[index] = fraction;
        onProgress(fractions.reduce((sum, value) => sum + value, 0) / fractions.length);
      };
      if (!previewObjectUrls.has(source)) {
        const response = await fetchAsset(source, signal);
        const video = await readPreview(response, report);
        signal.throwIfAborted();
        previewObjectUrls.set(source, URL.createObjectURL(video));
      }
      report(1);
    }));
  } while (mobileQuery.matches !== isMobile);
}

export async function loadHomeAssets(signal: AbortSignal, onProgress: (percent: number) => void) {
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
    const pageAssets = [
      waitForPageLoad(assetSignal),
      waitForHomeIslands(assetSignal),
      document.fonts.load('16px "Lemi Crayon"', 'ANeko 0123456789 \u9996\u9875!?\u3002'),
      loadGlobeAssets(),
    ];
    let previewsLoaded = 0;
    let pageAssetsLoaded = 0;
    let lastPercent = 0;

    function reportProgress() {
      if (assetSignal.aborted) return;
      const pageFraction = pageAssetsLoaded / pageAssets.length;
      const fraction = previewsLoaded * PREVIEW_PROGRESS_WEIGHT + pageFraction * (1 - PREVIEW_PROGRESS_WEIGHT);
      const percent = Math.min(99, Math.floor(fraction * 100));
      if (percent <= lastPercent) return;
      lastPercent = percent;
      onProgress(percent);
    }

    const previews = downloadPreviews(assetSignal, fraction => {
      previewsLoaded = fraction;
      reportProgress();
    });
    const pageReady = Promise.all(pageAssets.map(async asset => {
      await asset;
      pageAssetsLoaded++;
      reportProgress();
    }));
    await Promise.race([Promise.all([previews, pageReady]), abort]);
    onProgress(100);
  } finally {
    assetSignal.removeEventListener('abort', onAbort);
    assetController.abort();
    window.clearTimeout(timeout);
  }
}
