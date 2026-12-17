import {
  createProjection,
  formatDistance,
  toLocalShape,
  type CourseAnalysis,
  type FeatureCategory,
  type MultiPolygonRings,
  type SiteFeature,
  type Units,
  type Vec2,
} from '@throwzone/geometry';
import { CATEGORY_PRINT_COLOR, SEVERITY_COLOR, STATUS_COLOR } from '../map/colors';
import { escapeHtml } from '../ui/dom';

export interface PlanOptions {
  width: number;
  height: number;
  /** Space around the drawing, in SVG units. */
  padding?: number;
  units?: Units;
  /** Rotate the drawing by this many radians (counter-clockwise) before framing it. */
  rotation?: number;
  /** Only draw zones for this hole and frame the drawing around it. */
  holeId?: string;
  /** Draw the clearance buffer outlines. */
  clearance?: boolean;
  /** Draw hole numbers on tees. */
  labels?: boolean;
  /** Draw a north arrow and scale bar. */
  furniture?: boolean;
  /** Paper background colour; `none` for transparent. */
  background?: string;
  /** Unique prefix for ids inside the SVG, so several plans can share a page. */
  idPrefix?: string;
  /** Multiplier for marker, label and stroke sizes; use more than 1 for large prints. */
  symbolScale?: number;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

function rotate([x, y]: Vec2, angle: number): Vec2 {
  if (angle === 0) return [x, y];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [x * cos - y * sin, x * sin + y * cos];
}

function niceScaleLength(maxMeters: number, units: Units): { meters: number; label: string } {
  const factor = units === 'imperial' ? 0.3048 : 1;
  const max = maxMeters / factor;
  const steps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  const value = [...steps].reverse().find((s) => s <= max) ?? steps[0]!;
  return { meters: value * factor, label: formatDistance(value * factor, units) };
}

/**
 * Draw a course plan as an SVG string: site features, hole envelopes coloured by status,
 * lit-up conflicts, fairway lines, tees and baskets. Used by the report and tee signs, and
 * independent of map tiles so it prints crisply.
 */
export function renderPlanSvg(
  analysis: CourseAnalysis,
  features: readonly SiteFeature[],
  options: PlanOptions,
): string {
  const {
    width,
    height,
    padding = 16,
    units = 'metric',
    rotation = 0,
    holeId,
    clearance = true,
    labels = true,
    furniture = true,
    background = '#f7f9f3',
    idPrefix = 'plan',
    symbolScale: k = 1,
  } = options;
  const projection = createProjection(analysis.origin);
  const holes = holeId ? analysis.holes.filter((h) => h.hole.id === holeId) : analysis.holes;
  const conflicts = holeId
    ? analysis.conflicts.filter((c) => c.holeIds.includes(holeId))
    : analysis.conflicts;

  // Frame: the clearance outline of the holes in view, rotated.
  const framePoints = holes.flatMap((h) =>
    (h.envelope.clearance.length > 0 ? h.envelope.clearance : [[h.envelope.basketZone]]).flatMap(
      (polygon) => polygon[0] ?? [],
    ),
  );
  const rotated = framePoints.map((p) => rotate(p, rotation));
  let minX = Math.min(...rotated.map((p) => p[0]));
  let maxX = Math.max(...rotated.map((p) => p[0]));
  let minY = Math.min(...rotated.map((p) => p[1]));
  let maxY = Math.max(...rotated.map((p) => p[1]));
  if (!Number.isFinite(minX)) {
    minX = -50;
    maxX = 50;
    minY = -50;
    maxY = 50;
  }
  const innerWidth = width - 2 * padding;
  const innerHeight = height - 2 * padding;
  const scale = Math.min(
    innerWidth / Math.max(1, maxX - minX),
    innerHeight / Math.max(1, maxY - minY),
  );
  const offsetX = padding + (innerWidth - (maxX - minX) * scale) / 2;
  const offsetY = padding + (innerHeight - (maxY - minY) * scale) / 2;
  const toSvg = (p: Vec2): [number, number] => {
    const [x, y] = rotate(p, rotation);
    return [offsetX + (x - minX) * scale, height - offsetY - (y - minY) * scale];
  };
  const pathOf = (points: readonly Vec2[], close = false) =>
    points.length === 0
      ? ''
      : points
          .map((p, i) => {
            const [x, y] = toSvg(p);
            return `${i === 0 ? 'M' : 'L'}${fmt(x)} ${fmt(y)}`;
          })
          .join('') + (close ? 'Z' : '');
  const polygonsPath = (mp: MultiPolygonRings) =>
    mp.map((polygon) => polygon.map((ring) => pathOf(ring, true)).join('')).join('');

  const parts: string[] = [];
  const clipId = `${idPrefix}-clip`;
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" role="img" aria-label="Course plan">`,
    `<defs><clipPath id="${clipId}"><rect x="0" y="0" width="${width}" height="${height}"/></clipPath>` +
      `<marker id="${idPrefix}-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M1 1 9 5 1 9" fill="none" stroke="#0b1220" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>`,
  );
  if (background !== 'none') {
    parts.push(`<rect width="${width}" height="${height}" fill="${background}"/>`);
  }
  parts.push(`<g clip-path="url(#${clipId})">`);

  // Site features.
  const lineWidth = (category: FeatureCategory) =>
    category === 'road' ? Math.max(2.5 * k, 7 * scale) : Math.max(1.2 * k, 1.8 * scale);
  for (const feature of features) {
    const shape = toLocalShape(feature.geometry, projection);
    if (!shape) continue;
    const color = CATEGORY_PRINT_COLOR[feature.category];
    if (shape.kind === 'polygon') {
      parts.push(
        `<path d="${polygonsPath(shape.polygons)}" fill="${color}" fill-opacity="0.18" stroke="${color}" stroke-width="1" fill-rule="evenodd"/>`,
      );
    } else if (shape.kind === 'line') {
      const dash =
        feature.category === 'path' || feature.category === 'boundary'
          ? ' stroke-dasharray="5 4"'
          : '';
      parts.push(
        `<path d="${shape.lines.map((l) => pathOf(l)).join('')}" fill="none" stroke="${color}" stroke-width="${fmt(lineWidth(feature.category))}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.85"${dash}/>`,
      );
    } else {
      for (const point of shape.points) {
        const [x, y] = toSvg(point);
        parts.push(
          `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(3 * k)}" fill="${color}" stroke="#fff" stroke-width="${fmt(k)}"/>`,
        );
      }
    }
  }

  // Other holes' fairway lines, faint, when drawing a single hole.
  if (holeId) {
    for (const other of analysis.holes) {
      if (other.hole.id === holeId) continue;
      parts.push(
        `<path d="${pathOf(other.envelope.centerline)}" fill="none" stroke="#475569" stroke-width="${fmt(1.5 * k)}" stroke-dasharray="${fmt(2 * k)} ${fmt(4 * k)}" stroke-opacity="0.6"/>`,
      );
    }
  }

  // Envelopes.
  for (const hole of holes) {
    const color = STATUS_COLOR[hole.status];
    if (clearance) {
      parts.push(
        `<path d="${polygonsPath(hole.envelope.clearance)}" fill="none" stroke="${color}" stroke-width="${fmt(1.2 * k)}" stroke-dasharray="${fmt(6 * k)} ${fmt(4 * k)}" stroke-opacity="0.8"/>`,
      );
    }
    parts.push(
      `<path d="${polygonsPath(hole.envelope.spread)}" fill="${color}" fill-opacity="0.16" stroke="${color}" stroke-width="${fmt(1.2 * k)}" stroke-opacity="0.9"/>`,
      `<path d="${polygonsPath(hole.envelope.landing)}" fill="${color}" fill-opacity="0.34" stroke="${color}" stroke-width="${fmt(k)}"/>`,
    );
  }

  // Lit-up conflicts.
  for (const conflict of [...conflicts].reverse()) {
    const shape = toLocalShape(conflict.geometry, projection);
    if (!shape) continue;
    const color = SEVERITY_COLOR[conflict.severity];
    if (shape.kind === 'polygon') {
      parts.push(
        `<path d="${polygonsPath(shape.polygons)}" fill="${color}" fill-opacity="0.55" stroke="${color}" stroke-width="${fmt(2 * k)}"/>`,
      );
    } else if (shape.kind === 'line') {
      const d = shape.lines.map((l) => pathOf(l)).join('');
      parts.push(
        `<path d="${d}" fill="none" stroke="${color}" stroke-opacity="0.35" stroke-width="${fmt(9 * k)}" stroke-linecap="round"/>`,
        `<path d="${d}" fill="none" stroke="${color}" stroke-width="${fmt(3.2 * k)}" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    } else {
      for (const point of shape.points) {
        const [x, y] = toSvg(point);
        parts.push(
          `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(6 * k)}" fill="${color}" stroke="#fff" stroke-width="${fmt(2 * k)}"/>`,
        );
      }
    }
  }

  // Fairway lines, tees and baskets.
  for (const hole of holes) {
    const line = pathOf(hole.envelope.centerline);
    parts.push(
      `<path d="${line}" fill="none" stroke="#ffffff" stroke-width="${fmt(4.5 * k)}" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="${line}" fill="none" stroke="#0b1220" stroke-width="${fmt(2 * k)}" stroke-linecap="round" stroke-linejoin="round" marker-mid="url(#${idPrefix}-arrow)" marker-end="url(#${idPrefix}-arrow)"/>`,
    );
  }
  for (const hole of holes) {
    const centerline = hole.envelope.centerline;
    const [bx, by] = toSvg(centerline[centerline.length - 1]!);
    parts.push(
      `<circle cx="${fmt(bx)}" cy="${fmt(by)}" r="${fmt(6.5 * k)}" fill="#ffffff" stroke="#0b1220" stroke-width="${fmt(2.2 * k)}"/>`,
      `<circle cx="${fmt(bx)}" cy="${fmt(by)}" r="${fmt(2.2 * k)}" fill="#0b1220"/>`,
    );
    const [tx, ty] = toSvg(centerline[0]!);
    if (labels) {
      parts.push(
        `<rect x="${fmt(tx - 11 * k)}" y="${fmt(ty - 9 * k)}" width="${fmt(22 * k)}" height="${fmt(18 * k)}" rx="${fmt(4 * k)}" fill="#0b1220" stroke="${STATUS_COLOR[hole.status]}" stroke-width="${fmt(2 * k)}"/>`,
        `<text x="${fmt(tx)}" y="${fmt(ty + 4 * k)}" font-size="${fmt(11 * k)}" font-weight="700" text-anchor="middle" fill="#ffffff">${hole.hole.number}</text>`,
      );
    } else {
      parts.push(
        `<rect x="${fmt(tx - 9 * k)}" y="${fmt(ty - 5 * k)}" width="${fmt(18 * k)}" height="${fmt(10 * k)}" rx="${fmt(2 * k)}" fill="#0b1220"/>`,
      );
    }
  }
  parts.push('</g>');

  if (furniture) {
    // North arrow: north is +y before rotation.
    const north = rotate([0, 1], rotation);
    const cx = width - padding - 14 * k;
    const cy = padding + 18 * k;
    const angle = (Math.atan2(north[0], north[1]) * 180) / Math.PI;
    parts.push(
      `<g transform="translate(${fmt(cx)} ${fmt(cy)}) scale(${fmt(k)}) rotate(${fmt(angle)})"><circle r="13" fill="#ffffff" fill-opacity="0.9" stroke="#0b1220" stroke-width="1"/><path d="M0 -10 5 5 0 2 -5 5Z" fill="#0b1220"/><text x="0" y="-17" font-size="9" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#0b1220" transform="rotate(${fmt(-angle)} 0 -17)">N</text></g>`,
    );
    const bar = niceScaleLength(Math.max(1, (innerWidth * 0.28) / scale), units);
    const barPixels = bar.meters * scale;
    const x0 = padding + 4 * k;
    const y0 = height - padding - 6 * k;
    parts.push(
      `<g font-size="${fmt(9 * k)}" fill="#0b1220"><rect x="${fmt(x0 - 4 * k)}" y="${fmt(y0 - 16 * k)}" width="${fmt(barPixels + 8 * k)}" height="${fmt(22 * k)}" rx="${fmt(3 * k)}" fill="#ffffff" fill-opacity="0.85"/>` +
        `<path d="M${fmt(x0)} ${fmt(y0 - 4 * k)}v${fmt(4 * k)}h${fmt(barPixels)}v${fmt(-4 * k)}" fill="none" stroke="#0b1220" stroke-width="${fmt(1.5 * k)}"/>` +
        `<text x="${fmt(x0 + barPixels / 2)}" y="${fmt(y0 - 6 * k)}" text-anchor="middle">${escapeHtml(bar.label)}</text></g>`,
    );
  }
  parts.push('</svg>');
  return parts.join('');
}
