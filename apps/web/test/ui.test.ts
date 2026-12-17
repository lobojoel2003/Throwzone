import { describe, expect, it } from 'vitest';
import { parsePlaces, searchPlaces } from '../src/data/geocode';
import { escapeHtml, html, patch, raw } from '../src/ui/dom';
import {
  compassPoint,
  PROFILE_SLIDERS,
  renderHolesTab,
  renderMapControls,
  renderModeBanner,
  renderProfileTab,
  renderSiteTab,
  renderTopbar,
  sliderValueLabel,
} from '../src/ui/views';
import { defaultUi, emptyProject } from '../src/state/project';
import { demoAnalysis, demoState } from './fixtures';

describe('html helpers', () => {
  it('escapes interpolations but not SafeHtml', () => {
    const name = '<b>"Tom & Jerry\'s"</b>';
    expect(html`<p>${name}</p>`.toString()).toBe(
      '<p>&lt;b&gt;&quot;Tom &amp; Jerry&#39;s&quot;&lt;/b&gt;</p>',
    );
    expect(html`<p>${raw('<i>ok</i>')}</p>`.toString()).toBe('<p><i>ok</i></p>');
    expect(html`${[1, raw('<br>'), null, undefined, false, 'x']}`.toString()).toBe('1<br>x');
    expect(escapeHtml(null)).toBe('');
  });

  it('patches only when markup changes', () => {
    const element = { innerHTML: '' } as unknown as Element;
    expect(patch(element, '<p>a</p>')).toBe(true);
    expect(patch(element, '<p>a</p>')).toBe(false);
    expect(patch(element, raw('<p>b</p>'))).toBe(true);
    expect(element.innerHTML).toBe('<p>b</p>');
    expect(patch(null, 'x')).toBe(false);
  });
});

describe('views', () => {
  const state = demoState();
  const analysis = demoAnalysis(state.project);

  it('names compass points', () => {
    expect(compassPoint(0)).toBe('N');
    expect(compassPoint(117)).toBe('ESE');
    expect(compassPoint(359)).toBe('N');
    expect(compassPoint(-90)).toBe('W');
  });

  it('renders the top bar with history and profile state', () => {
    const markup = renderTopbar(state, true, false).toString();
    expect(markup).toContain('value="Riverbend Park (demo)"');
    expect(markup).toMatch(/data-action="redo"[^>]*disabled/);
    expect(markup).toContain('<option value="park" selected>');
  });

  it('renders a welcome card for an empty course', () => {
    const markup = renderHolesTab({ project: emptyProject(), ui: defaultUi() }, null).toString();
    expect(markup).toContain('Lay out a course');
    expect(markup).toContain('data-action="load-demo"');
  });

  it('renders the course status, hole list and worst conflicts', () => {
    const markup = renderHolesTab(state, analysis).toString();
    expect(markup).toContain('Changes required');
    expect(markup.match(/data-action="select-hole"/g)).toHaveLength(9);
    expect(markup).toContain('Worst conflicts');
  });

  it('renders the selected hole with its conflicts and focused mitigation', () => {
    const hole = analysis.holes[0]!;
    const conflict = analysis.conflicts.find((c) => hole.conflictIds.includes(c.id))!;
    const markup = renderHolesTab(
      {
        ...state,
        ui: { ...state.ui, selectedHoleId: hole.hole.id, focusedConflictId: conflict.id },
      },
      analysis,
    ).toString();
    expect(markup).toContain('Hole 1');
    expect(markup).toContain('value="Picnic Grove"');
    expect(markup).toContain(conflict.mitigation.slice(0, 30));
    expect(markup).toContain('data-action="ignore-feature"');
  });

  it('shows drawing tools and hints for each mode', () => {
    for (const mode of ['add-hole', 'add-waypoint', 'draw-hazard'] as const) {
      const s = { ...state, ui: { ...state.ui, mode } };
      expect(renderHolesTab(s, analysis).toString()).toContain('mode-hint');
      expect(renderModeBanner(s, analysis).toString()).toContain('<kbd>Esc</kbd>');
    }
    expect(renderModeBanner(state, analysis).toString()).toBe('');
  });

  it('renders the site tab with counts, layers and hazards', () => {
    const s = {
      ...state,
      project: {
        ...state.project,
        hazards: [
          {
            id: 'h',
            category: 'boundary' as const,
            geometry: { type: 'Point' as const, coordinates: [0, 0] as [number, number] },
          },
        ],
        ignoredFeatureIds: [state.project.osm.features[0]!.id],
      },
      ui: { ...state.ui, osmStatus: 'error' as const, osmMessage: 'Server busy' },
    };
    const markup = renderSiteTab(s).toString();
    expect(markup).toContain('features loaded');
    expect(markup).toContain('Server busy');
    expect(markup).toContain('Ignored features');
    expect(markup).toContain('data-action="delete-hazard"');
  });

  it('renders the profile tab and slider labels', () => {
    const locked = renderProfileTab(state).toString();
    expect(locked).toContain('(choose Custom to edit)');
    expect(locked.match(/type="range"[^>]*disabled/g)).toHaveLength(PROFILE_SLIDERS.length);
    const custom = renderProfileTab({
      ...state,
      project: { ...state.project, profileId: 'custom' },
    }).toString();
    expect(custom.match(/type="range"[^>]*disabled/g)).toBeNull();
    const [angle, overshoot, , throwLength, , , factor] = PROFILE_SLIDERS;
    expect(sliderValueLabel(angle!, 18, 'metric')).toBe('±18°');
    expect(sliderValueLabel(overshoot!, 0.25, 'metric')).toBe('25%');
    expect(sliderValueLabel(throwLength!, 120, 'imperial')).toBe('394 ft');
    expect(sliderValueLabel(factor!, 1, 'metric')).toBe('1.0×');
  });

  it('renders basemap controls with the active choice pressed', () => {
    const markup = renderMapControls({ ...state, ui: { ...state.ui, basemap: 'plan' } }).toString();
    expect(markup).toMatch(/data-value="plan"\s+aria-pressed="true"/);
    expect(markup).toMatch(/data-value="satellite"\s+aria-pressed="false"/);
  });
});

describe('geocoding', () => {
  it('parses Nominatim results into places', () => {
    expect(
      parsePlaces([
        { display_name: 'Hilltop Park', boundingbox: ['46.8', '46.82', '-92.11', '-92.09'] },
        { display_name: 'Broken', boundingbox: ['x', '1', '2', '3'] },
        { boundingbox: ['1', '2', '3', '4'] },
      ]),
    ).toEqual([{ name: 'Hilltop Park', bbox: [-92.11, 46.8, -92.09, 46.82] }]);
    expect(parsePlaces('nope')).toEqual([]);
  });

  it('searches with the right parameters', async () => {
    let requested = '';
    const fetchImpl = (async (url: string) => {
      requested = url;
      return Response.json([]);
    }) as unknown as typeof fetch;
    expect(await searchPlaces('  Hilltop Park ', { fetchImpl })).toEqual([]);
    expect(requested).toContain('q=Hilltop+Park');
    expect(requested).toContain('format=jsonv2');
    expect(await searchPlaces('x', { fetchImpl })).toEqual([]);
    const failing = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
    await expect(searchPlaces('park', { fetchImpl: failing })).rejects.toThrow(/503/);
  });
});
