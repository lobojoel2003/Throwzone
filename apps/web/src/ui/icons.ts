const icon = (body: string, viewBox = '0 0 24 24') =>
  `<svg class="icon" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** Hand-drawn 24×24 stroke icons. */
export const ICONS = {
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  hole: icon(
    '<path d="M12 21V8"/><path d="M5 8a7 4 0 0 1 14 0"/><path d="M7 8l2 7M17 8l-2 7M9 15h6"/>',
  ),
  dogleg: icon(
    '<path d="M5 20V12a4 4 0 0 1 4-4h10"/><path d="m15 4 4 4-4 4"/><circle cx="5" cy="20" r="1.5"/>',
  ),
  hazard: icon(
    '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  ),
  layers: icon('<path d="m12 2 10 6-10 6L2 8l10-6Z"/><path d="m2 16 10 6 10-6"/>'),
  download: icon('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>'),
  upload: icon('<path d="M12 21V9M7 14l5-5 5 5"/><path d="M5 3h14"/>'),
  report: icon(
    '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  ),
  sign: icon(
    '<path d="M12 22v-6M12 8V2"/><rect x="4" y="8" width="16" height="8" rx="1.5"/><path d="M8 12h8"/>',
  ),
  undo: icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
  redo: icon('<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>'),
  trash: icon('<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>'),
  close: icon('<path d="M18 6 6 18M6 6l12 12"/>'),
  up: icon('<path d="m18 15-6-6-6 6"/>'),
  down: icon('<path d="m6 9 6 6 6-6"/>'),
  swap: icon('<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>'),
  target: icon(
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  ),
  focus: icon(
    '<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/><circle cx="12" cy="12" r="3"/>',
  ),
  globe: icon(
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  ),
  refresh: icon(
    '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12A9 9 0 0 1 18.5 5.8L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  ),
  eyeOff: icon(
    '<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 5.4-1.6"/>',
  ),
  eye: icon(
    '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  ),
  info: icon('<circle cx="12" cy="12" r="9"/><path d="M12 16v-5M12 8h.01"/>'),
  keyboard: icon(
    '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  ),
  mountain: icon('<path d="m3 20 6-11 4 7 2-3 6 7Z"/>'),
  file: icon(
    '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6"/>',
  ),
  sparkles: icon('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/>'),
  print: icon(
    '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  ),
  check: icon('<path d="m5 12 5 5 9-10"/>'),
  more: icon(
    '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  ),
  basket: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6.5 6.5 9 14h6l2.5-7.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 6.5 11 14M14 6.5 13 14" stroke="currentColor" stroke-width="1.2"/><path d="M8 14h8l-1 3H9Z" fill="currentColor"/><path d="M12 17v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  logo: `<svg class="logo-mark" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#0b1220"/><path d="M32 54 12.6 17.2A42 42 0 0 1 51.4 17.2Z" fill="#c6f432" fill-opacity=".2" stroke="#c6f432" stroke-width="3" stroke-linejoin="round"/><ellipse cx="32" cy="23" rx="9.5" ry="6" fill="#c6f432"/><circle cx="32" cy="52" r="4.5" fill="#fff"/></svg>`,
} as const;

export type IconName = keyof typeof ICONS;
