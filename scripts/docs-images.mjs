#!/usr/bin/env node
/**
 * Regenerate the images in docs/images:
 *   - envelope-model.svg, drawn from the geometry library
 *   - app.png, hole-detail.png, report.png and tee-signs.png, captured from the built app
 *
 * Usage: npm run build && npm run docs:images
 * Screenshots use the Terrain basemap so they do not depend on imagery services.
 */
/* global document -- used inside page.evaluate callbacks */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { analyzeCourse, createProjection, PARK_PROFILE } from '../packages/geometry/dist/index.js';

const out = new URL('../docs/images/', import.meta.url);
mkdirSync(out, { recursive: true });

// ------------------------------------------------------------------ envelope diagram

function envelopeDiagram() {
  const origin = [-92.1, 46.81];
  const frame = createProjection(origin);
  const at = (x, y) => frame.inverse([x, y]);
  const hole = { id: 'h', number: 1, tee: at(0, 0), basket: at(110, 0) };
  const trail = [
    [85, -70],
    [135, 70],
  ];
  const bench = [55, 30];
  const features = [
    {
      id: 'path',
      category: 'path',
      name: 'Lakeside Trail',
      geometry: { type: 'LineString', coordinates: trail.map(([x, y]) => at(x, y)) },
    },
    { id: 'bench', category: 'amenity', geometry: { type: 'Point', coordinates: at(...bench) } },
  ];
  const analysis = analyzeCourse({ holes: [hole], features }, { origin, profile: PARK_PROFILE });
  const env = analysis.holes[0].envelope;
  const severity = Object.fromEntries(analysis.conflicts.map((c) => [c.featureId, c.severity]));

  const W = 1200;
  const H = 660;
  const s = 3.1; // px per metre
  const ox = 110;
  const oy = 330;
  const X = (x) => +(ox + x * s).toFixed(1);
  const Y = (y) => +(oy - y * s).toFixed(1);
  const P = ([x, y]) => `${X(x)} ${Y(y)}`;
  const path = (mp) =>
    mp
      .map((poly) =>
        poly.map((ring) => ring.map((p, i) => `${i ? 'L' : 'M'}${P(p)}`).join('') + 'Z').join(''),
      )
      .join('');
  const conflictLine = analysis.conflicts.find((c) => c.featureId === 'path');
  const lit = conflictLine.geometry.coordinates
    .map((line) => line.map((p, i) => `${i ? 'L' : 'M'}${P(frame.forward(p))}`).join(''))
    .join('');
  const reach = env.throws[0].reach;
  const half = (d) =>
    PARK_PROFILE.teeHalfWidthMeters + d * Math.tan((PARK_PROFILE.spreadAngleDeg * Math.PI) / 180);
  const note = ([ax, ay], [lx, ly], text, color = '#0b1220', anchor = 'start') =>
    `<path d="M${X(ax)} ${Y(ay)}L${lx} ${ly}" stroke="#64748b" stroke-width="1.4" fill="none"/>` +
    `<circle cx="${X(ax)}" cy="${Y(ay)}" r="3.5" fill="#334155"/>` +
    `<text x="${lx + (anchor === 'end' ? -8 : 8)}" y="${ly + 6}" text-anchor="${anchor}" font-size="17" font-weight="650" fill="${color}">${text}</text>`;

  const trailTop = trail[1];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif">
  <rect width="${W}" height="${H}" rx="18" fill="#f7f9f3"/>
  <text x="40" y="54" font-size="25" font-weight="800" fill="#0b1220">How Throwzone sizes a hole’s envelope</text>
  <text x="40" y="84" font-size="16" fill="#55627a">A 110 m (361 ft) hole under the Public park profile. Anything inside the dashed line is checked.</text>
  <path d="${path(env.clearance)}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="9 6"/>
  <path d="${path(env.spread)}" fill="#f59e0b" fill-opacity="0.16" stroke="#f59e0b" stroke-width="2"/>
  <path d="${path(env.landing)}" fill="#f59e0b" fill-opacity="0.38" stroke="#f59e0b" stroke-width="1.5"/>
  <path d="M${P(trail[0])}L${P(trail[1])}" stroke="#b45309" stroke-width="4" stroke-dasharray="10 7" fill="none"/>
  <path d="${lit}" stroke="#ff4d4f" stroke-opacity="0.35" stroke-width="16" stroke-linecap="round" fill="none"/>
  <path d="${lit}" stroke="#ff4d4f" stroke-width="5" stroke-linecap="round" fill="none"/>
  <circle cx="${X(bench[0])}" cy="${Y(bench[1])}" r="7" fill="#4da3ff" stroke="#fff" stroke-width="2.5"/>
  <path d="M${P([0, 0])}L${P([reach, half(reach)])}" stroke="#334155" stroke-width="1.2" stroke-dasharray="3 5"/>
  <path d="M${P([0, 0])}L${P([110, 0])}" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
  <path d="M${P([0, 0])}L${P([110, 0])}" stroke="#0b1220" stroke-width="3" stroke-linecap="round"/>
  <rect x="${X(0) - 18}" y="${Y(0) - 13}" width="36" height="26" rx="6" fill="#0b1220" stroke="#ff4d4f" stroke-width="3"/>
  <text x="${X(0)}" y="${Y(0) + 6}" text-anchor="middle" font-size="16" font-weight="800" fill="#fff">1</text>
  <circle cx="${X(110)}" cy="${Y(0)}" r="11" fill="#fff" stroke="#0b1220" stroke-width="3"/><circle cx="${X(110)}" cy="${Y(0)}" r="3.5" fill="#0b1220"/>
  ${note([40, half(40)], [250, 128], `Errant-throw cone: ±${PARK_PROFILE.spreadAngleDeg}° from the line of play`, '#0b1220')}
  ${note([0, -PARK_PROFILE.teeHalfWidthMeters], [70, 590], `Tee pad: the cone starts ${PARK_PROFILE.teeHalfWidthMeters} m either side`)}
  ${note([110, -env.throws[0].landingAcross], [640, 540], `Landing zone and ${PARK_PROFILE.basketBufferMeters} m putting buffer`)}
  ${note([reach, 0], [690, 300], `Overshoot: +${Math.round(PARK_PROFILE.overshootFraction * 100)}% past the basket (reaches ${Math.round(reach)} m)`)}
  ${note([reach + PARK_PROFILE.clearanceMeters * 0.7, -PARK_PROFILE.clearanceMeters * 0.7], [690, 420], `Safety buffer: ${PARK_PROFILE.clearanceMeters} m beyond the cone`)}
  ${note(bench, [240, 196], `Bench in the buffer: ${severity.bench}`, '#1d6fd1', 'end')}
  ${note(
    trailTop.map((v, i) => (i ? v - 10 : v - 3.6)),
    [690, 170],
    `Trail through the landing zone: ${severity.path}`,
    '#d11a2a',
  )}
  <g transform="translate(40 ${H - 26})" font-size="15" fill="#334155">
    <rect y="-11" width="18" height="12" rx="3" fill="#f59e0b" fill-opacity="0.38" stroke="#f59e0b"/><text x="26" y="0">Landing zone</text>
    <rect x="150" y="-11" width="18" height="12" rx="3" fill="#f59e0b" fill-opacity="0.16" stroke="#f59e0b"/><text x="176" y="0">Errant-throw cone</text>
    <rect x="335" y="-11" width="18" height="12" rx="3" fill="none" stroke="#f59e0b" stroke-dasharray="4 3"/><text x="361" y="0">Safety buffer</text>
    <rect x="490" y="-8" width="22" height="6" rx="3" fill="#ff4d4f"/><text x="520" y="0">Lit-up conflict</text>
    <text x="1120" y="0" text-anchor="end" fill="#64748b">Drawn by @throwzone/geometry</text>
  </g>
</svg>
`;
}

writeFileSync(new URL('envelope-model.svg', out), envelopeDiagram());
console.log('wrote docs/images/envelope-model.svg');

// ------------------------------------------------------------------ app screenshots

if (process.argv.includes('--svg-only')) process.exit(0);

const { chromium } = await import('@playwright/test');
const port = 4180;
const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], {
  cwd: new URL('../apps/web/', import.meta.url),
  stdio: 'ignore',
  // Own process group, so stopping it also stops the vite process npx starts.
  detached: true,
});
const stopServer = () => {
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    server.kill();
  }
};
try {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`http://localhost:${port}/`)).ok) break;
    } catch {
      await sleep(200);
    }
  }
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('docs')) {
      localStorage.clear();
      localStorage.setItem(
        'throwzone:prefs',
        JSON.stringify({ basemap: 'plan', units: 'imperial' }),
      );
      sessionStorage.setItem('docs', '1');
    }
  });
  const settle = () => page.waitForTimeout(3500);
  const shot = async (name, target = page) => {
    await target.screenshot({ path: new URL(name, out).pathname, type: 'png' });
    console.log(`wrote docs/images/${name}`);
  };

  await page.goto(`http://localhost:${port}/?demo`);
  await page.waitForSelector('#map[data-ready="true"]');
  await settle();
  await shot('app.png');

  await page.locator('.hole-item').nth(2).click();
  await page.waitForTimeout(800);
  await page.locator('[data-testid="hole-detail"] .conflict-main').first().click();
  await settle();
  await shot('hole-detail.png');

  await page.getByRole('button', { name: 'Safety report' }).click();
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('.doc-toolbar')?.remove());
  await shot('report.png', page.locator('.report-page').first());
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1340, height: 900 });
  await page.getByRole('button', { name: 'Tee signs' }).click();
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    document.querySelector('.doc-toolbar')?.remove();
    const pages = document.querySelector('.doc-pages');
    pages.style.background = '#0b1220';
    pages.style.gridTemplateColumns = 'repeat(3, 400px)';
    [...pages.children].slice(3).forEach((el) => el.remove());
    pages.querySelectorAll('figcaption').forEach((el) => el.remove());
  });
  await shot('tee-signs.png', page.locator('.doc-pages'));
  await browser.close();
} finally {
  stopServer();
}
