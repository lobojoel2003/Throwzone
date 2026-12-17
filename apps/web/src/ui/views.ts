import {
  CATEGORY_INFO,
  describeConflict,
  FEATURE_CATEGORIES,
  formatDistance,
  formatElevation,
  PROFILES,
  statusLabel,
  type Conflict,
  type CourseAnalysis,
  type FeatureCategory,
  type HoleAnalysis,
  type SafetyProfile,
  type Severity,
} from '@throwzone/geometry';
import { CATEGORY_COLOR, SEVERITY_COLOR, STATUS_COLOR } from '../map/colors';
import { activeProfile } from '../state/project';
import type { AppState, Basemap } from '../state/types';
import { html, raw, type SafeHtml } from './dom';
import { ICONS } from './icons';

const COMPASS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

export function compassPoint(degrees: number): string {
  return COMPASS[Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16]!;
}

const SEVERITY_NAME: Record<Severity, string> = {
  critical: 'Critical',
  warning: 'Warning',
  notice: 'Notice',
};

function countBadges(counts: Record<Severity, number>): SafeHtml {
  return html`${(['critical', 'warning', 'notice'] as const).map((s) =>
    counts[s] > 0
      ? html`<span class="badge badge-${s}" title="${counts[s]} ${SEVERITY_NAME[s].toLowerCase()}"
          >${counts[s]}</span
        >`
      : null,
  )}`;
}

// ---------------------------------------------------------------- top bar

export function renderTopbar(state: AppState, canUndo: boolean, canRedo: boolean): SafeHtml {
  const { project, ui } = state;
  return html`
    <div class="brand">
      ${raw(ICONS.logo)}
      <span class="wordmark">Throwzone</span>
    </div>
    <label class="course-name">
      <span class="sr-only">Course name</span>
      <input
        type="text"
        id="course-name"
        value="${project.name}"
        spellcheck="false"
        maxlength="80"
        data-change="rename"
      />
    </label>
    <div class="toolbar-group" role="group" aria-label="History">
      <button
        type="button"
        class="icon-btn"
        data-action="undo"
        title="Undo (Ctrl+Z)"
        ${canUndo ? '' : 'disabled'}
      >
        ${raw(ICONS.undo)}
      </button>
      <button
        type="button"
        class="icon-btn"
        data-action="redo"
        title="Redo (Ctrl+Shift+Z)"
        ${canRedo ? '' : 'disabled'}
      >
        ${raw(ICONS.redo)}
      </button>
    </div>
    <div class="spacer"></div>
    <label class="select-wrap" title="Safety profile: the assumptions behind every envelope">
      <span class="select-label">Profile</span>
      <select data-change="profile" id="profile-select">
        ${PROFILES.map(
          (p) =>
            html`<option value="${p.id}" ${project.profileId === p.id ? 'selected' : ''}>
              ${p.name}
            </option>`,
        )}
        <option value="custom" ${project.profileId === 'custom' ? 'selected' : ''}>Custom…</option>
      </select>
    </label>
    <div class="segmented" role="group" aria-label="Units">
      <button
        type="button"
        data-action="units"
        data-value="imperial"
        aria-pressed="${String(ui.units === 'imperial')}"
      >
        ft
      </button>
      <button
        type="button"
        data-action="units"
        data-value="metric"
        aria-pressed="${String(ui.units === 'metric')}"
      >
        m
      </button>
    </div>
    <button
      type="button"
      class="btn"
      data-action="open-signs"
      ${project.holes.length ? '' : 'disabled'}
    >
      ${raw(ICONS.sign)}<span>Tee signs</span>
    </button>
    <button
      type="button"
      class="btn btn-primary"
      data-action="open-report"
      ${project.holes.length ? '' : 'disabled'}
    >
      ${raw(ICONS.report)}<span>Safety report</span>
    </button>
    <div class="menu" data-menu>
      <button
        type="button"
        class="icon-btn"
        data-action="toggle-menu"
        aria-haspopup="true"
        title="File"
      >
        ${raw(ICONS.more)}
      </button>
      <div class="menu-panel" role="menu">
        <button type="button" role="menuitem" data-action="export-geojson">
          ${raw(ICONS.download)}Export layout (GeoJSON)
        </button>
        <button type="button" role="menuitem" data-action="open-file">
          ${raw(ICONS.upload)}Open layout…
        </button>
        <button type="button" role="menuitem" data-action="import-hazards">
          ${raw(ICONS.hazard)}Import hazards (GeoJSON)…
        </button>
        <hr />
        <button type="button" role="menuitem" data-action="load-demo">
          ${raw(ICONS.sparkles)}Load demo course
        </button>
        <button type="button" role="menuitem" data-action="new-course">
          ${raw(ICONS.file)}New course
        </button>
        <hr />
        <button type="button" role="menuitem" data-action="shortcuts">
          ${raw(ICONS.keyboard)}Keyboard shortcuts
        </button>
        <button type="button" role="menuitem" data-action="about">
          ${raw(ICONS.info)}About Throwzone
        </button>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------- sidebar: holes tab

function statusCard(analysis: CourseAnalysis | null, state: AppState): SafeHtml {
  const holes = analysis?.holes.length ?? 0;
  if (!analysis || holes === 0) {
    return html`<section class="card welcome">
      <h2>Lay out a course</h2>
      <p>
        Place each tee and basket on the map. Throwzone draws the landing zone and errant-throw cone
        for every hole and lights up anything nearby they reach.
      </p>
      <div class="welcome-actions">
        <button type="button" class="btn btn-primary" data-action="mode" data-value="add-hole">
          ${raw(ICONS.plus)}Draw first hole
        </button>
        <button type="button" class="btn" data-action="load-demo">
          ${raw(ICONS.sparkles)}Load demo
        </button>
      </div>
      <button type="button" class="link-btn" data-action="open-file">Open a saved layout…</button>
    </section>`;
  }
  const { counts, status } = analysis;
  return html`<section class="card status-card status-${status}" data-testid="course-status">
    <div class="status-row">
      <span class="status-dot"></span>
      <strong>${statusLabel(status)}</strong>
    </div>
    <div class="status-counts">
      <div><b>${counts.critical}</b><span>critical</span></div>
      <div><b>${counts.warning}</b><span>warnings</span></div>
      <div><b>${counts.notice}</b><span>notices</span></div>
    </div>
    <div class="status-meta">
      ${holes} hole${holes === 1 ? '' : 's'} ·
      ${formatDistance(analysis.totalLengthMeters, state.ui.units)} of fairway ·
      ${state.project.osm.fetchedAt ? `${state.project.osm.features.length} mapped features` : 'site features not loaded'}
    </div>
  </section>`;
}

const MODE_HINT: Record<string, string> = {
  'add-hole': 'Click the map to place a tee, then click again for the basket.',
  'add-waypoint': 'Click on or near the selected fairway to add a dogleg point.',
  'draw-hazard': 'Click to add points. Double-click or press Enter to finish.',
};

function tools(state: AppState): SafeHtml {
  const { mode, hazardCategory, selectedHoleId } = state.ui;
  const button = (value: string, icon: SafeHtml, label: string, disabled = false, title = '') =>
    html`<button
      type="button"
      class="tool ${mode === value ? 'is-active' : ''}"
      data-action="mode"
      data-value="${value}"
      aria-pressed="${String(mode === value)}"
      ${disabled ? 'disabled' : ''}
      title="${title}"
    >
      ${icon}<span>${label}</span>
    </button>`;
  return html`<section class="tools">
    <div class="tool-row">
      ${button('add-hole', raw(ICONS.hole), 'Add hole', false, 'Add a hole (H)')}
      ${button('add-waypoint', raw(ICONS.dogleg), 'Dogleg', !selectedHoleId, 'Add a dogleg to the selected hole (W)')}
      ${button('draw-hazard', raw(ICONS.hazard), 'Hazard', false, 'Draw a hazard that is not on the map (D)')}
    </div>
    ${
      mode === 'draw-hazard'
        ? html`<label class="field inline">
            <span>Hazard type</span>
            <select data-change="hazard-category">
              ${FEATURE_CATEGORIES.map(
                (c) =>
                  html`<option value="${c}" ${c === hazardCategory ? 'selected' : ''}>
                    ${CATEGORY_INFO[c].label}
                  </option>`,
              )}
            </select>
          </label>`
        : null
    }
    ${
      mode !== 'select'
        ? html`<p class="mode-hint">
            ${MODE_HINT[mode]}
            <button type="button" class="link-btn" data-action="mode" data-value="select">
              Done (Esc)
            </button>
          </p>`
        : null
    }
  </section>`;
}

function holeList(state: AppState, analysis: CourseAnalysis | null): SafeHtml {
  if (!analysis || analysis.holes.length === 0) return html``;
  return html`<section class="hole-list" aria-label="Holes">
    <ol>
      ${analysis.holes.map(
        (h) =>
          html`<li>
            <button
              type="button"
              class="hole-item status-${h.status} ${h.hole.id === state.ui.selectedHoleId ? 'is-selected' : ''}"
              data-action="select-hole"
              data-id="${h.hole.id}"
            >
              <span class="hole-num">${h.hole.number}</span>
              <span class="hole-name"
                >${h.hole.name || `Hole ${h.hole.number}`}<small
                  >Par ${h.hole.par ?? 3} · ${formatDistance(h.lengthMeters, state.ui.units)}</small
                ></span
              >
              <span class="hole-badges"
                >${h.status === 'clear' && h.counts.notice === 0 ? raw(`<span class="ok">${ICONS.check}</span>`) : countBadges(h.counts)}</span
              >
            </button>
          </li>`,
      )}
    </ol>
  </section>`;
}

function conflictCard(conflict: Conflict, state: AppState): SafeHtml {
  const focused = conflict.id === state.ui.focusedConflictId;
  return html`<li
    class="conflict severity-${conflict.severity} ${focused ? 'is-focused' : ''}"
    data-conflict="${conflict.id}"
  >
    <button
      type="button"
      class="conflict-main"
      data-action="focus-conflict"
      data-id="${conflict.id}"
    >
      <span class="pill pill-${conflict.severity}">${SEVERITY_NAME[conflict.severity]}</span>
      <span class="conflict-text">${describeConflict(conflict, state.ui.units)}</span>
    </button>
    ${
      focused
        ? html`<div class="conflict-more">
            <p>${conflict.mitigation}</p>
            ${
              conflict.featureId
                ? html`<button
                    type="button"
                    class="btn btn-small"
                    data-action="ignore-feature"
                    data-id="${conflict.featureId}"
                  >
                    ${raw(ICONS.eyeOff)}Ignore this feature
                  </button>`
                : null
            }
          </div>`
        : null
    }
  </li>`;
}

function holeDetail(hole: HoleAnalysis, analysis: CourseAnalysis, state: AppState): SafeHtml {
  const { units } = state.ui;
  const conflicts = analysis.conflicts.filter((c) => hole.conflictIds.includes(c.id));
  const index = analysis.holes.indexOf(hole);
  const par = hole.hole.par ?? 3;
  return html`<section class="card hole-detail" data-testid="hole-detail">
    <header class="detail-header">
      <h2>Hole ${hole.hole.number}</h2>
      <span class="status-chip status-${hole.status}">${statusLabel(hole.status)}</span>
      <button
        type="button"
        class="icon-btn"
        data-action="zoom-hole"
        data-id="${hole.hole.id}"
        title="Zoom to hole"
      >
        ${raw(ICONS.focus)}
      </button>
    </header>
    <div class="detail-fields">
      <label class="field">
        <span>Name</span>
        <input
          type="text"
          value="${hole.hole.name ?? ''}"
          placeholder="Optional"
          maxlength="60"
          data-change="hole-name"
          data-id="${hole.hole.id}"
        />
      </label>
      <div class="field">
        <span>Par</span>
        <div class="segmented small" role="group" aria-label="Par">
          ${[2, 3, 4, 5].map(
            (p) =>
              html`<button
                type="button"
                data-action="par"
                data-id="${hole.hole.id}"
                data-value="${p}"
                aria-pressed="${String(par === p)}"
              >
                ${p}
              </button>`,
          )}
        </div>
      </div>
    </div>
    <dl class="stats">
      <div>
        <dt>Length</dt>
        <dd>${formatDistance(hole.lengthMeters, units)}</dd>
      </div>
      <div>
        <dt>Plays like</dt>
        <dd>${hole.elevationDelta === null ? '—' : formatDistance(hole.playsLikeMeters, units)}</dd>
      </div>
      <div>
        <dt>Elevation</dt>
        <dd>${formatElevation(hole.elevationDelta, units)}</dd>
      </div>
      <div>
        <dt>Throws to</dt>
        <dd>${Math.round(hole.bearingDeg)}° ${compassPoint(hole.bearingDeg)}</dd>
      </div>
      <div>
        <dt>Throws</dt>
        <dd>${hole.envelope.throws.length}</dd>
      </div>
      <div>
        <dt>Doglegs</dt>
        <dd>${hole.hole.waypoints?.length ?? 0}</dd>
      </div>
    </dl>
    <div class="detail-actions">
      <button type="button" class="btn btn-small" data-action="mode" data-value="add-waypoint">
        ${raw(ICONS.dogleg)}Dogleg
      </button>
      ${
        hole.hole.waypoints?.length
          ? html`<button
              type="button"
              class="btn btn-small"
              data-action="clear-waypoints"
              data-id="${hole.hole.id}"
            >
              Straighten
            </button>`
          : null
      }
      <button
        type="button"
        class="btn btn-small"
        data-action="reverse-hole"
        data-id="${hole.hole.id}"
        title="Swap tee and basket"
      >
        ${raw(ICONS.swap)}Reverse
      </button>
      <span class="spacer"></span>
      <button
        type="button"
        class="icon-btn"
        data-action="move-hole"
        data-id="${hole.hole.id}"
        data-value="-1"
        title="Play earlier"
        ${index === 0 ? 'disabled' : ''}
      >
        ${raw(ICONS.up)}
      </button>
      <button
        type="button"
        class="icon-btn"
        data-action="move-hole"
        data-id="${hole.hole.id}"
        data-value="1"
        title="Play later"
        ${index === analysis.holes.length - 1 ? 'disabled' : ''}
      >
        ${raw(ICONS.down)}
      </button>
      <button
        type="button"
        class="icon-btn danger"
        data-action="delete-hole"
        data-id="${hole.hole.id}"
        title="Delete hole"
      >
        ${raw(ICONS.trash)}
      </button>
    </div>
    <h3 class="section-title">Conflicts <span class="muted">${conflicts.length}</span></h3>
    ${
      conflicts.length === 0
        ? html`<p class="empty-note">
            ${raw(ICONS.check)} Nothing mapped falls inside this hole's envelope or safety buffer.
          </p>`
        : html`<ul class="conflicts">
            ${conflicts.map((c) => conflictCard(c, state))}
          </ul>`
    }
  </section>`;
}

function courseConflicts(analysis: CourseAnalysis, state: AppState): SafeHtml {
  if (analysis.holes.length === 0) return html``;
  const top = analysis.conflicts.filter((c) => c.severity !== 'notice').slice(0, 12);
  return html`<section class="card">
    <h3 class="section-title">
      Worst conflicts <span class="muted">${analysis.conflicts.length} total</span>
    </h3>
    ${
      top.length === 0
        ? html`<p class="empty-note">
            ${raw(ICONS.check)} No critical conflicts or warnings. Select a hole to see its notices.
          </p>`
        : html`<ul class="conflicts">
            ${top.map((c) => conflictCard(c, state))}
          </ul>`
    }
  </section>`;
}

export function renderHolesTab(state: AppState, analysis: CourseAnalysis | null): SafeHtml {
  const selected = analysis?.holes.find((h) => h.hole.id === state.ui.selectedHoleId);
  return html`
    ${statusCard(analysis, state)}
    ${analysis && analysis.holes.length > 0 ? tools(state) : state.ui.mode !== 'select' ? tools(state) : null}
    ${holeList(state, analysis)}
    ${selected && analysis ? holeDetail(selected, analysis, state) : analysis ? courseConflicts(analysis, state) : null}
  `;
}

// ---------------------------------------------------------------- sidebar: site tab

export function renderSiteTab(state: AppState): SafeHtml {
  const { project, ui } = state;
  const counts = new Map<FeatureCategory, number>();
  for (const f of [...project.osm.features, ...project.hazards]) {
    counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
  }
  const fetched = project.osm.fetchedAt
    ? new Date(project.osm.fetchedAt).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : null;
  const ignored = [...project.osm.features, ...project.hazards].filter((f) =>
    project.ignoredFeatureIds.includes(f.id),
  );
  return html`
    <section class="card">
      <h3 class="section-title">OpenStreetMap features</h3>
      <p class="muted small">
        ${
          fetched
            ? html`${project.osm.features.length} features loaded ${fetched}.`
            : html`Load the paths, roads, playgrounds, parking, buildings and park boundaries around
              the course.`
        }
      </p>
      <button
        type="button"
        class="btn btn-primary wide"
        data-action="load-osm"
        ${ui.osmStatus === 'loading' ? 'disabled' : ''}
      >
        ${raw(ui.osmStatus === 'loading' ? '<span class="spinner"></span>' : ICONS.globe)}
        ${ui.osmStatus === 'loading' ? 'Loading…' : fetched ? 'Reload for this area' : 'Load features for this area'}
      </button>
      ${ui.osmMessage ? html`<p class="${ui.osmStatus === 'error' ? 'error-note' : 'muted small'}">${ui.osmMessage}</p>` : null}
    </section>
    <section class="card">
      <h3 class="section-title">Layers</h3>
      <ul class="layer-list">
        ${FEATURE_CATEGORIES.map(
          (c) =>
            html`<li>
              <label class="check">
                <input
                  type="checkbox"
                  data-change="layer-category"
                  data-value="${c}"
                  ${ui.layers.categories[c] ? 'checked' : ''}
                />
                <span class="swatch" style="--swatch:${CATEGORY_COLOR[c]}"></span>
                <span>${CATEGORY_INFO[c].label}</span>
                <span class="muted">${counts.get(c) ?? 0}</span>
              </label>
            </li>`,
        )}
        <li>
          <label class="check"
            ><input
              type="checkbox"
              data-change="layer-envelopes"
              ${ui.layers.envelopes ? 'checked' : ''}
            /><span class="swatch" style="--swatch:${STATUS_COLOR.clear}"></span
            ><span>Envelopes</span></label
          >
        </li>
        <li>
          <label class="check"
            ><input
              type="checkbox"
              data-change="layer-clearance"
              ${ui.layers.clearance ? 'checked' : ''}
            /><span class="swatch dashed" style="--swatch:${STATUS_COLOR.clear}"></span
            ><span>Safety buffers</span></label
          >
        </li>
      </ul>
      <p class="muted small">
        Hidden layers are still checked. To leave a feature out of the checks, click it on the map
        and choose “Ignore”.
      </p>
    </section>
    <section class="card">
      <h3 class="section-title">
        Your hazards <span class="muted">${project.hazards.length}</span>
      </h3>
      <p class="muted small">
        Add what OpenStreetMap is missing: a property line from the county parcel map, a new
        shelter, a planned path.
      </p>
      <div class="button-row">
        <button type="button" class="btn btn-small" data-action="mode" data-value="draw-hazard">
          ${raw(ICONS.hazard)}Draw
        </button>
        <button type="button" class="btn btn-small" data-action="import-hazards">
          ${raw(ICONS.upload)}Import GeoJSON
        </button>
      </div>
      ${
        project.hazards.length
          ? html`<ul class="plain-list">
              ${project.hazards.map(
                (h) =>
                  html`<li>
                    <span class="swatch" style="--swatch:${CATEGORY_COLOR[h.category]}"></span>
                    <span class="grow">${h.name ?? CATEGORY_INFO[h.category].singular}</span>
                    <button
                      type="button"
                      class="icon-btn small danger"
                      data-action="delete-hazard"
                      data-id="${h.id}"
                      title="Delete"
                    >
                      ${raw(ICONS.trash)}
                    </button>
                  </li>`,
              )}
            </ul>`
          : null
      }
    </section>
    ${
      ignored.length
        ? html`<section class="card">
            <h3 class="section-title">
              Ignored features <span class="muted">${ignored.length}</span>
            </h3>
            <ul class="plain-list">
              ${ignored.map(
                (f) =>
                  html`<li>
                    <span class="swatch" style="--swatch:${CATEGORY_COLOR[f.category]}"></span>
                    <span class="grow">${f.name ?? CATEGORY_INFO[f.category].singular}</span>
                    <button
                      type="button"
                      class="btn btn-small"
                      data-action="restore-feature"
                      data-id="${f.id}"
                    >
                      Restore
                    </button>
                  </li>`,
              )}
            </ul>
          </section>`
        : null
    }
  `;
}

// ---------------------------------------------------------------- sidebar: profile tab

interface Slider {
  key: keyof SafetyProfile;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: 'deg' | 'm' | '%' | 'x';
}

export const PROFILE_SLIDERS: Slider[] = [
  { key: 'spreadAngleDeg', label: 'Spread angle', min: 5, max: 35, step: 1, unit: 'deg' },
  { key: 'overshootFraction', label: 'Overshoot', min: 0, max: 0.5, step: 0.05, unit: '%' },
  { key: 'overshootMinMeters', label: 'Minimum overshoot', min: 0, max: 50, step: 1, unit: 'm' },
  { key: 'maxThrowMeters', label: 'Longest throw', min: 50, max: 200, step: 5, unit: 'm' },
  { key: 'basketBufferMeters', label: 'Putting buffer', min: 2, max: 25, step: 1, unit: 'm' },
  { key: 'clearanceMeters', label: 'Safety buffer', min: 0, max: 40, step: 1, unit: 'm' },
  { key: 'elevationFactor', label: 'Elevation factor', min: 0, max: 2, step: 0.1, unit: 'x' },
];

export function sliderValueLabel(
  slider: Slider,
  value: number,
  units: 'metric' | 'imperial',
): string {
  switch (slider.unit) {
    case 'deg':
      return `±${value}°`;
    case '%':
      return `${Math.round(value * 100)}%`;
    case 'x':
      return `${value.toFixed(1)}×`;
    case 'm':
      return formatDistance(value, units);
  }
}

export function renderProfileTab(state: AppState): SafeHtml {
  const profile = activeProfile(state.project);
  return html`
    <section class="card">
      <h3 class="section-title">Safety profile</h3>
      <div class="profile-options">
        ${PROFILES.map(
          (p) =>
            html`<label class="radio-card ${state.project.profileId === p.id ? 'is-active' : ''}">
              <input
                type="radio"
                name="profile"
                value="${p.id}"
                data-change="profile"
                ${state.project.profileId === p.id ? 'checked' : ''}
              />
              <strong>${p.name}</strong>
              <span>${p.description}</span>
            </label>`,
        )}
        <label class="radio-card ${state.project.profileId === 'custom' ? 'is-active' : ''}">
          <input
            type="radio"
            name="profile"
            value="custom"
            data-change="profile"
            ${state.project.profileId === 'custom' ? 'checked' : ''}
          />
          <strong>Custom</strong>
          <span>Start from the current profile and tune each assumption.</span>
        </label>
      </div>
    </section>
    <section class="card">
      <h3 class="section-title">
        Assumptions${state.project.profileId === 'custom' ? '' : html` <span class="muted">(choose Custom to edit)</span>`}
      </h3>
      <div class="sliders">
        ${PROFILE_SLIDERS.map((s) => {
          const value = profile[s.key] as number;
          return html`<label class="slider">
            <span class="slider-label"
              >${s.label}<output data-output="${s.key}"
                >${sliderValueLabel(s, value, state.ui.units)}</output
              ></span
            >
            <input
              type="range"
              min="${s.min}"
              max="${s.max}"
              step="${s.step}"
              value="${value}"
              data-change="profile-value"
              data-key="${s.key}"
              ${state.project.profileId === 'custom' ? '' : 'disabled'}
            />
          </label>`;
        })}
      </div>
      <p class="muted small">
        The PDGA's design guidance gives no distances. These values are explicit, adjustable design
        heuristics, printed on every report.
      </p>
    </section>
  `;
}

// ---------------------------------------------------------------- map overlays

export function renderMapControls(state: AppState): SafeHtml {
  const option = (value: Basemap, label: string) =>
    html`<button
      type="button"
      data-action="basemap"
      data-value="${value}"
      aria-pressed="${String(state.ui.basemap === value)}"
    >
      ${label}
    </button>`;
  return html`<div class="segmented floating" role="group" aria-label="Basemap">
      ${option('satellite', 'Satellite')}${option('streets', 'Streets')}${option('plan', 'Terrain')}
    </div>
    <button
      type="button"
      class="chip-toggle floating"
      data-action="terrain3d"
      aria-pressed="${String(state.ui.layers.terrain3d)}"
      title="Show terrain in 3D"
    >
      ${raw(ICONS.mountain)}3D
    </button>`;
}

export function renderLegend(): SafeHtml {
  return html`<div class="legend-row">
      <span class="legend-swatch" style="--c:${STATUS_COLOR.clear}"></span>Clear
    </div>
    <div class="legend-row">
      <span class="legend-swatch" style="--c:${STATUS_COLOR.review}"></span>Review
    </div>
    <div class="legend-row">
      <span class="legend-swatch" style="--c:${STATUS_COLOR.unsafe}"></span>Changes required
    </div>
    <div class="legend-sep"></div>
    <div class="legend-row"><span class="legend-zone landing"></span>Landing zone</div>
    <div class="legend-row"><span class="legend-zone spread"></span>Errant-throw cone</div>
    <div class="legend-row"><span class="legend-zone clearance"></span>Safety buffer</div>
    <div class="legend-row">
      <span class="legend-line" style="--c:${SEVERITY_COLOR.critical}"></span>Conflict
    </div>`;
}

export function renderModeBanner(state: AppState, analysis: CourseAnalysis | null): SafeHtml {
  const { mode } = state.ui;
  if (mode === 'select') return html``;
  const next = (analysis?.holes.length ?? 0) + 1;
  const text = {
    'add-hole': `Hole ${next}: click to place the tee, then the basket.`,
    'add-waypoint': 'Click near the fairway to add a dogleg point.',
    'draw-hazard': `Drawing ${CATEGORY_INFO[state.ui.hazardCategory].singular.toLowerCase()}: click to add points, double-click or Enter to finish.`,
  }[mode];
  return html`<div class="mode-banner">${text} <kbd>Esc</kbd></div>`;
}
