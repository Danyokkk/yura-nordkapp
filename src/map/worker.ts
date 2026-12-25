// The part of the map library that works beside the page. Its file is asked for early, so the map does not wait for it.
import url from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

export const workerUrl = url;
export const warmWorker = (): void => { if (import.meta.env.PROD) fetch(url, { priority: 'low' } as RequestInit).catch(() => {}); };
