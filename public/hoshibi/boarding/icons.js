// Small line icons shared by the terminal and the cabin.
const paths = {
  volume: 'M11 4 5.7 9H2v6h3.7l5.3 5ZM15 8q4 4 0 8M18 4.5q8 7.5 0 15',
  mute: 'M11 4 5.7 9H2v6h3.7l5.3 5ZM16 9l6 6m0-6-6 6',
  settings: 'M9.6 2h4.8l.8 2.7 2 .9L20 5l2.3 4-2 2v2l2 2-2.3 4-2.8-.6-2 .9-.8 2.7H9.6l-.8-2.7-2-.9L4 19l-2.3-4 2-2v-2l-2-2L4 5l2.8.6 2-.9ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4.5 2.6q-1.5.7-1.5 2.3M12 17h.01',
  layers: 'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  window: 'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0Zm.4 6q7-4 13.2-.2M13 7v4m-2-2h4',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  chevron: 'M9 5l7 7-7 7',
  ticket: 'M2 5h20v4a3 3 0 0 0 0 6v4H2v-4a3 3 0 0 0 0-6ZM15 5v2m0 4v2m0 4v2',
  arrow: 'M3 12h17m-6-6 6 6-6 6',
  check: 'm5 12 5 5L20 7',
  x: 'm5 5 14 14m0-14L5 19',
  flight: 'M2 19h20M3 9l4 1 11-5q3-1.5 4 1.5L8 14l-6-3ZM11 8 6 5l2-1 7 2',
  lean: 'M10 4H4v6m10-6h6v6M4 14v6h6m10-6v6h-6',
  next: 'm5 5 10 7-10 7ZM19 5v14',
  prev: 'M19 5 9 12l10 7ZM5 5v14',
  play: 'M6 4l13 8-13 8Z',
  pause: 'M8 5v14M16 5v14',
  home: 'm3 11 9-8 9 8m-16-1v11h5v-7h4v7h5V10',
  eye: 'M2 12q10-16 20 0-10 16-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
};
export function icon(name) {
  return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
}
