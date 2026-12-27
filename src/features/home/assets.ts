import { preloadPlane } from '../travel/plane';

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

export async function loadAssets(signal: AbortSignal, onProgress: (percent: number) => void) {
  const assetController = new AbortController();
  const assetSignal = AbortSignal.any([signal, assetController.signal]);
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
      preloadPlane(),
    ];
    let loaded = 0;
    const pageReady = Promise.all(pageAssets.map(async asset => {
      await asset;
      if (!assetSignal.aborted) onProgress(Math.floor(++loaded * 100 / pageAssets.length));
    }));
    await Promise.race([pageReady, abort]);
  } finally {
    assetSignal.removeEventListener('abort', onAbort);
    assetController.abort();
  }
}
