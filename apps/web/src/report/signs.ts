import {
  formatDistance,
  metersToFeet,
  type Conflict,
  type CourseAnalysis,
  type HoleAnalysis,
  type SiteFeature,
  type Units,
} from '@throwzone/geometry';
import { escapeHtml } from '../ui/dom';
import { renderPlanSvg } from './plan-svg';

export const SIGN_WIDTH = 1200;
export const SIGN_HEIGHT = 1800;

/** Plain-language warnings for players, worst first, at most `limit`. */
export function playerWarnings(
  hole: HoleAnalysis,
  conflicts: readonly Conflict[],
  units: Units,
  limit = 3,
): string[] {
  const own = conflicts.filter((c) => c.holeIds[0] === hole.hole.id && c.severity !== 'notice');
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const c of own) {
    const where =
      c.distanceMeters < 1
        ? `crosses the fairway ${formatDistance(c.alongMeters, units)} out`
        : `lies ${formatDistance(c.distanceMeters, units)} off the fairway`;
    const other = c.holeNumbers[1];
    let text: string;
    switch (c.kind) {
      case 'feature':
        text = {
          playground: `Playground ${where}. Do not throw while children are near.`,
          road: `Road ${where}. Never throw toward traffic.`,
          path: `Walkers and cyclists: the path ${where}. Wait until it is clear.`,
          parking: `Parking ${where}. Watch for cars and people.`,
          building: `Buildings ${where}. Throw away from them.`,
          boundary: `Property line ${where}. Retrieve discs only with permission.`,
          sport: `Sports area ${where}. Wait while it is in use.`,
          amenity: `Benches and picnic area ${where}. Watch for people sitting.`,
        }[c.category ?? 'path'];
        break;
      case 'crossing':
        text = `This fairway crosses hole ${other}. Check both fairways before you throw.`;
        break;
      case 'tee-exposure':
        text = `Tee ${other} is within range. Wait for players there to clear.`;
        break;
      case 'basket-exposure':
        text = `Basket ${other} is within range. Wait for players putting to clear.`;
        break;
      case 'fairway-overlap':
        text = `Shares space with hole ${other}. Watch for players on hole ${other}.`;
        break;
    }
    const key = `${c.kind}:${c.category ?? ''}:${other ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(text);
    if (lines.length >= limit) break;
  }
  return lines;
}

function wrap(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = (line + ' ' + word).trim();
    }
  }
  if (line) lines.push(line);
  return lines;
}

export interface SignContext {
  courseName: string;
  analysis: CourseAnalysis;
  features: readonly SiteFeature[];
  /** Units for the large distance; the other system is shown beside it. */
  units: Units;
}

/**
 * A 12 × 18 inch tee sign as SVG: hole number, par, distance in feet and metres, a map of
 * the hole rotated so the throw goes up the sign, and warnings drawn from its conflicts.
 */
export function buildTeeSignSvg(hole: HoleAnalysis, context: SignContext): string {
  const { analysis, units } = context;
  const W = SIGN_WIDTH;
  const H = SIGN_HEIGHT;
  const firstThrow = hole.envelope.throws[0];
  const rotation = firstThrow ? Math.PI / 2 - firstThrow.angle : 0;
  const mapTop = 470;
  const mapHeight = 900;
  const plan = renderPlanSvg(analysis, context.features, {
    width: W - 120,
    height: mapHeight,
    padding: 40,
    units,
    rotation,
    holeId: hole.hole.id,
    labels: false,
    clearance: true,
    background: '#eef2e6',
    idPrefix: `sign-${hole.hole.number}`,
    symbolScale: 2.6,
  });
  const feet = Math.round(metersToFeet(hole.lengthMeters));
  const meters = Math.round(hole.lengthMeters);
  const primary = units === 'imperial' ? `${feet}` : `${meters}`;
  const primaryUnit = units === 'imperial' ? 'FT' : 'M';
  const secondary = units === 'imperial' ? `${meters} m` : `${feet} ft`;
  const delta = hole.elevationDelta;
  const elevation =
    delta !== null && Math.abs(delta) >= 1
      ? `${formatDistance(Math.abs(delta), units)} ${delta < 0 ? 'downhill' : 'uphill'} · plays like ${formatDistance(hole.playsLikeMeters, units)}`
      : null;
  const warnings = playerWarnings(hole, analysis.conflicts, units);
  const name = hole.hole.name ? escapeHtml(hole.hole.name) : '';

  const warningBlocks: string[] = [];
  let y = mapTop + mapHeight + 70;
  if (warnings.length > 0) {
    warningBlocks.push(
      `<text x="60" y="${y}" font-size="34" font-weight="800" letter-spacing="3" fill="#b91c1c">⚠ CAUTION</text>`,
    );
    y += 22;
    for (const warning of warnings) {
      for (const line of wrap(warning, 52)) {
        y += 44;
        warningBlocks.push(
          `<text x="60" y="${y}" font-size="34" fill="#0b1220">${escapeHtml(line)}</text>`,
        );
      }
      y += 14;
    }
  } else {
    warningBlocks.push(
      `<text x="60" y="${y}" font-size="34" font-weight="700" fill="#166534">Fairway clear of mapped paths, roads and play areas.</text>`,
    );
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif">`,
    `<rect width="${W}" height="${H}" rx="36" fill="#ffffff"/>`,
    `<rect x="0" y="0" width="${W}" height="420" rx="36" fill="#0b1220"/>`,
    `<rect x="0" y="380" width="${W}" height="40" fill="#0b1220"/>`,
    `<text x="60" y="92" font-size="38" font-weight="600" letter-spacing="2" fill="#c6f432">${escapeHtml(context.courseName.toUpperCase())}</text>`,
    `<text x="60" y="160" font-size="40" font-weight="700" letter-spacing="8" fill="#94a3b8">HOLE</text>`,
    `<text x="52" y="365" font-size="230" font-weight="900" fill="#ffffff">${hole.hole.number}</text>`,
    name ? `<text x="60" y="404" font-size="30" fill="#cbd5e1">${name}</text>` : '',
    `<text x="${W - 60}" y="160" font-size="40" font-weight="700" letter-spacing="8" text-anchor="end" fill="#94a3b8">PAR</text>`,
    `<text x="${W - 60}" y="250" font-size="110" font-weight="900" text-anchor="end" fill="#ffffff">${hole.hole.par ?? 3}</text>`,
    `<text x="${W - 60}" y="345" font-size="80" font-weight="900" text-anchor="end" fill="#c6f432">${primary}<tspan font-size="44" dx="10">${primaryUnit}</tspan></text>`,
    `<text x="${W - 60}" y="395" font-size="34" text-anchor="end" fill="#cbd5e1">${secondary}${elevation ? ` · ${escapeHtml(elevation)}` : ''}</text>`,
    `<g transform="translate(60 ${mapTop})"><rect width="${W - 120}" height="${mapHeight}" rx="20" fill="#eef2e6"/>${plan.replace('<svg ', `<svg x="0" y="0" `)}</g>`,
    ...warningBlocks,
    `<text x="60" y="${H - 50}" font-size="26" fill="#64748b">Throw only when the landing zone and paths are clear. Let other park users pass.</text>`,
    `</svg>`,
  ].join('');
}
