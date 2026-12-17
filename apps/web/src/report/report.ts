import {
  describeConflict,
  formatDistance,
  formatElevation,
  statusLabel,
  type CourseAnalysis,
  type SafetyProfile,
  type SiteFeature,
  type Units,
} from '@throwzone/geometry';
import type { Project } from '../state/types';
import { html, raw, type SafeHtml } from '../ui/dom';
import { buildLabel, type BuildInfo } from './build-info';
import { renderPlanSvg } from './plan-svg';

export interface ReportContext {
  project: Project;
  analysis: CourseAnalysis;
  features: readonly SiteFeature[];
  units: Units;
  build: BuildInfo;
  now?: Date;
}

/** How many conflicts fit on the first page before the rest move to the appendix. */
export const FIRST_PAGE_CONFLICTS = 4;

const severityLabel = { critical: 'Critical', warning: 'Warning', notice: 'Notice' } as const;

function assumptions(profile: SafetyProfile, units: Units): SafeHtml {
  const d = (m: number) => formatDistance(m, units);
  return html`<dl class="report-assumptions">
    <dt>Profile</dt>
    <dd>${profile.name}</dd>
    <dt>Spread cone</dt>
    <dd>
      ±${profile.spreadAngleDeg}° from the line of play, ${d(profile.teeHalfWidthMeters * 2)} wide
      at the tee
    </dd>
    <dt>Overshoot</dt>
    <dd>
      ${Math.round(profile.overshootFraction * 100)}% of each throw, at least
      ${d(profile.overshootMinMeters)}
    </dd>
    <dt>Longest throw</dt>
    <dd>${d(profile.maxThrowMeters)}; longer fairways are split into several throws</dd>
    <dt>Putting buffer</dt>
    <dd>${d(profile.basketBufferMeters)} around each basket</dd>
    <dt>Safety buffer</dt>
    <dd>${d(profile.clearanceMeters)} beyond every cone and landing zone</dd>
    <dt>Elevation</dt>
    <dd>A basket below the tee adds ${profile.elevationFactor}× the drop to every cone's reach</dd>
  </dl>`;
}

function conflictItems(context: ReportContext, from: number, to: number): SafeHtml {
  const conflicts = context.analysis.conflicts.slice(from, to);
  return html`${conflicts.map(
    (c) =>
      html`<li class="report-conflict severity-${c.severity}">
        <span class="pill pill-${c.severity}">${severityLabel[c.severity]}</span>
        <span class="report-conflict-holes">Hole ${c.holeNumbers.join(' & ')}</span>
        <p>${describeConflict(c, context.units)}</p>
        <p class="report-mitigation">${c.mitigation}</p>
      </li>`,
  )}`;
}

/** Markup for the printable safety report: one page, plus an appendix if needed. */
export function buildReportHtml(context: ReportContext): string {
  const { project, analysis, units, build } = context;
  const now = context.now ?? new Date();
  const date = now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const { counts } = analysis;
  const plan = renderPlanSvg(analysis, context.features, {
    width: 400,
    height: 330,
    units,
    idPrefix: 'report-plan',
  });
  const holeRows = analysis.holes.map(
    (h) =>
      html`<tr class="status-${h.status}">
        <td class="num"><span class="status-dot"></span>${h.hole.number}</td>
        <td>${formatDistance(h.lengthMeters, units)}</td>
        <td>${formatElevation(h.elevationDelta, units)}</td>
        <td>${h.hole.par ?? '—'}</td>
        <td class="count ${h.counts.critical ? 'has-critical' : ''}">${h.counts.critical}</td>
        <td class="count ${h.counts.warning ? 'has-warning' : ''}">${h.counts.warning}</td>
        <td class="count">${h.counts.notice}</td>
      </tr>`,
  );
  const total = analysis.conflicts.length;
  const overflow = total - FIRST_PAGE_CONFLICTS;
  const osmDate = project.osm.fetchedAt
    ? new Date(project.osm.fetchedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;
  const hazards = project.hazards.length;

  const page1 = html`<article class="report-page" data-page="1">
    <header class="report-header">
      <div class="report-brand">
        <svg viewBox="0 0 64 64" class="report-logo" aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#0b1220" />
          <path
            d="M32 54 12.6 17.2A42 42 0 0 1 51.4 17.2Z"
            fill="#c6f432"
            fill-opacity=".2"
            stroke="#c6f432"
            stroke-width="3"
            stroke-linejoin="round"
          />
          <ellipse cx="32" cy="23" rx="9.5" ry="6" fill="#c6f432" />
          <circle cx="32" cy="52" r="4.5" fill="#fff" />
        </svg>
        <div>
          <div class="report-kicker">Disc golf course safety report</div>
          <h1>${project.name}</h1>
        </div>
      </div>
      <div class="report-meta">
        <div>${date}</div>
        <div>
          ${analysis.holes.length} holes · ${formatDistance(analysis.totalLengthMeters, units)} of
          fairway
        </div>
        <div>Profile: ${analysis.profile.name}</div>
      </div>
    </header>

    <section class="report-status status-${analysis.status}">
      <strong>${statusLabel(analysis.status)}</strong>
      <span>${counts.critical} critical</span>
      <span>${counts.warning} warnings</span>
      <span>${counts.notice} notices</span>
    </section>

    <div class="report-grid">
      <figure class="report-plan">
        ${raw(plan)}
        <figcaption>
          <span class="key key-landing"></span>Landing zone
          <span class="key key-spread"></span>Errant-throw cone
          <span class="key key-clearance"></span>Safety buffer
          <span class="key key-conflict"></span>Conflict
        </figcaption>
      </figure>
      <table class="report-holes">
        <thead>
          <tr>
            <th>#</th>
            <th>Length</th>
            <th>Elev.</th>
            <th>Par</th>
            <th title="Critical conflicts">Crit.</th>
            <th title="Warnings">Warn.</th>
            <th title="Notices">Note</th>
          </tr>
        </thead>
        <tbody>
          ${holeRows}
        </tbody>
      </table>
    </div>

    <section class="report-conflicts">
      <h2>${total === 0 ? 'No conflicts found' : 'Conflicts to resolve'}</h2>
      ${
        total === 0
          ? html`<p>
              Every hole's landing zones, cones and safety buffers are clear of the mapped paths,
              playgrounds, roads, parking, buildings, property lines and other fairways.
            </p>`
          : html`<ol>
              ${conflictItems(context, 0, FIRST_PAGE_CONFLICTS)}
            </ol>`
      }
      ${overflow > 0 ? html`<p class="report-more">${overflow} more conflicts are listed in the appendix.</p>` : null}
    </section>

    <div class="report-columns">
      <section>
        <h3>Assumptions</h3>
        ${assumptions(analysis.profile, units)}
      </section>
      <section>
        <h3>Data</h3>
        <p>
          Site features:
          OpenStreetMap${osmDate ? html` (fetched ${osmDate})` : html` (not loaded)`}${
            hazards
              ? html`, plus ${hazards} feature${hazards === 1 ? '' : 's'} drawn or imported by the
                designer`
              : null
          }.
          ${
            project.ignoredFeatureIds.length
              ? html`${project.ignoredFeatureIds.length}
                feature${project.ignoredFeatureIds.length === 1 ? '' : 's'} excluded by the
                designer.`
              : null
          }
        </p>
        <p>Elevation: Mapzen Terrain Tiles on AWS Open Data.</p>
        <p class="report-disclaimer">
          A screening aid, not an engineering certification. Walk every hole on site and confirm
          sight lines before building tee pads.
        </p>
      </section>
      <section class="report-signoff">
        <h3>Review</h3>
        <div class="signoff-line"><span>Reviewed by</span></div>
        <div class="signoff-line"><span>Organisation</span></div>
        <div class="signoff-line"><span>Date</span></div>
      </section>
    </div>

    <footer class="report-footer">
      <span>Generated by Throwzone ${buildLabel(build)}</span>
      <span>Map data © OpenStreetMap contributors (ODbL)</span>
    </footer>
  </article>`;

  const appendix =
    overflow > 0
      ? html`<article class="report-page report-appendix" data-page="2">
          <header class="report-header compact">
            <h2>Appendix: all conflicts · ${project.name}</h2>
          </header>
          <ol start="${FIRST_PAGE_CONFLICTS + 1}" class="report-appendix-list">
            ${conflictItems(context, FIRST_PAGE_CONFLICTS, total)}
          </ol>
          <footer class="report-footer">
            <span>Generated by Throwzone ${buildLabel(build)}</span>
          </footer>
        </article>`
      : null;

  return html`${page1}${appendix}`.toString();
}
