// One drawn icon set: 24 px grid, 1.9 px round strokes.
const P: Record<string, string> = {
  follow: '<circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M12 2.6v3.2M12 18.2v3.2M2.6 12h3.2M18.2 12h3.2"/>',
  whole: '<circle cx="5.6" cy="18.6" r="2.2"/><circle cx="18.4" cy="5.4" r="2.2"/><path d="M7.8 18.6h7.4a3.3 3.3 0 0 0 0-6.6H8.8a3.3 3.3 0 0 1 0-6.6h7.4"/>',
  layers: '<path d="m12 3.6 8.6 4.6L12 12.8 3.4 8.2zM4.2 12.6l7.8 4.2 7.8-4.2M4.2 16.6l7.8 4.2 7.8-4.2"/>',
  share: '<path d="M12 15.2V3.8M7.8 7.6 12 3.4l4.2 4.2M5 12.4v6.2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6.2"/>',
  refresh: '<path d="M19.6 11.2A7.8 7.8 0 0 0 5.4 8.2M4.4 12.8a7.8 7.8 0 0 0 14.2 3M5 3.8v4.6h4.6M19 20.2v-4.6h-4.6"/>',
  download: '<path d="M12 3.8v11.4M7.8 11.2 12 15.4l4.2-4.2M5 19.8h14"/>',
  play: '<path d="M7.6 4.9v14.2a.7.7 0 0 0 1.07.6l11.2-7.1a.7.7 0 0 0 0-1.2L8.67 4.3a.7.7 0 0 0-1.07.6z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8.2 5v14M15.8 5v14" stroke-width="3.2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  up: '<path d="m6 14.6 6-6 6 6"/>', down: '<path d="m6 9.4 6 6 6-6"/>',
  plus: '<path d="M12 5.4v13.2M5.4 12h13.2"/>', minus: '<path d="M5.4 12h13.2"/>',
  compass: '<path d="M12 3.4 15.4 12h-6.8z" fill="#F2570F" stroke="none"/><path d="M12 20.6 8.6 12h6.8z" fill="currentColor" stroke="none" opacity=".55"/>',
  sound: '<path d="M4 9.6h3.4L12 5.6v12.8l-4.6-4H4z"/><path d="M15.4 9a4.4 4.4 0 0 1 0 6M18 6.4a8 8 0 0 1 0 11.2"/>',
  mute: '<path d="M4 9.6h3.4L12 5.6v12.8l-4.6-4H4z"/><path d="m15.8 9.6 5 4.8M20.8 9.6l-5 4.8"/>',
  eye: '<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.7"/>',
  out: '<path d="M13.6 4.4h6v6M19.2 4.8l-8 8M10 5.4H6.4a2 2 0 0 0-2 2v10.2a2 2 0 0 0 2 2h10.2a2 2 0 0 0 2-2V14"/>',
  mountain: '<path d="m2.8 18.8 6.4-11 3.8 6.4 2.2-3.4 6 8z"/>',
  chart: '<path d="M4.4 19.6h15.2M7 16.4v-4M12 16.4V7.6M17 16.4v-6.2"/>',
  door: '<path d="M13.4 4.2H7.2a1.4 1.4 0 0 0-1.4 1.4v12.8a1.4 1.4 0 0 0 1.4 1.4h6.2M11.6 12h8M16.4 8.6l3.4 3.4-3.4 3.4"/>',
  fuel: '<path d="M5.4 20V6a1.8 1.8 0 0 1 1.8-1.8h5.2A1.8 1.8 0 0 1 14.2 6v14M3.8 20h12M7.8 7.4h4v3.4h-4zM14.2 12.2h1.6a1.4 1.4 0 0 1 1.4 1.4v2.6a1.5 1.5 0 0 0 3 0V9.4l-2.6-2.6"/>',
  camera: '<path d="M4.8 7.6h2.7l1.5-2.4h6l1.5 2.4h2.7a1.8 1.8 0 0 1 1.8 1.8v7.8a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 17.2V9.4a1.8 1.8 0 0 1 1.8-1.8z"/><circle cx="12" cy="13" r="3.3"/>',
  person: '<circle cx="12" cy="6" r="2.7"/><path d="M12 10.4c-3 0-4 1.8-4 4.2v1.6h1.8l.6 4.8h3.2l.6-4.8H16v-1.6c0-2.4-1-4.2-4-4.2z"/>',
  map: '<path d="m3.8 6.4 5.2-2 6 2.4 5.2-2v12.8l-5.2 2-6-2.4-5.2 2zM9 4.6v12.4M15 7v12.4"/>',
  check: '<path d="m4.8 12.6 4.6 4.6L19.4 6.8"/>',
  car: '<path d="M4 16.6v-3.4l2-5a2 2 0 0 1 1.9-1.4h8.2A2 2 0 0 1 18 8.2l2 5v3.4M4 13.2h16M4 16.6h16M6 16.6v2M18 16.6v2"/>',
};
export const icon = (n: keyof typeof P | string, size = 22): string =>
  `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] ?? ''}</svg>`;
export const twitchMark = (size = 18): string =>
  `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor" aria-hidden="true"><path d="M4.3 2.5 3 5.9v13.7h4.7V22h2.6l2.5-2.4h3.8l5.1-5.1v-12zm15.6 11-3 3h-4.7l-2.5 2.5v-2.5h-4V4.3h14.2zM17 7.7v5.1h-1.7V7.7zm-4.7 0v5.1h-1.7V7.7z"/></svg>`;
