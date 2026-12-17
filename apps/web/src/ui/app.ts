import {
  analyzeCourse,
  CATEGORY_INFO,
  FEATURE_CATEGORIES,
  getProfile,
  type CourseAnalysis,
  type FeatureCategory,
  type SafetyProfile,
  type Units,
} from '@throwzone/geometry';
import { loadDemoProject } from '../data/demo';
import { ElevationSampler } from '../data/elevation';
import {
  exportProject,
  fileSlug,
  importHazards,
  importProject,
  ImportError,
  isProjectFile,
} from '../data/geojson-io';
import { searchPlaces, type Place } from '../data/geocode';
import { fetchSiteFeatures, OverpassError, type BBox } from '../data/overpass';
import { MapController } from '../map/controller';
import { TERRAIN_TILES } from '../map/style';
import { BUILD, buildLabel, versionLabel } from '../report/build-info';
import { buildReportHtml } from '../report/report';
import { buildTeeSignSvg } from '../report/signs';
import { savePrefs, saveProject } from '../state/persistence';
import {
  activeFeatures,
  activeProfile,
  allPositions,
  elevationKey,
  emptyProject,
  ignoreFeature,
  moveHole,
  removeHazard,
  removeHole,
  restoreFeature,
  reverseHole,
  updateHole,
  withElevations,
} from '../state/project';
import type { Store } from '../state/store';
import type { AppState, Basemap, Mode, ProfileId, Project } from '../state/types';
import { confirmDialog, showDialog } from './dialog';
import { DocumentView } from './document-view';
import { download, html, patch, pickTextFile, raw } from './dom';
import { ICONS } from './icons';
import { toast } from './toast';
import {
  PROFILE_SLIDERS,
  renderHolesTab,
  renderMapControls,
  renderModeBanner,
  renderProfileTab,
  renderSiteTab,
  renderTopbar,
  sliderValueLabel,
} from './views';

type Tab = 'holes' | 'site' | 'profile';

/** Memoised course analysis: recomputed only when its inputs change. */
export class AnalysisCache {
  private inputs: unknown[] = [];
  private result: CourseAnalysis | null = null;

  get(state: AppState): CourseAnalysis {
    const { project, ui } = state;
    const inputs = [
      project.holes,
      project.osm.features,
      project.hazards,
      project.ignoredFeatureIds,
      project.profileId,
      project.customProfile,
      ui.elevations,
    ];
    if (this.result && inputs.every((value, i) => value === this.inputs[i])) return this.result;
    this.inputs = inputs;
    this.result = analyzeCourse(
      { holes: withElevations(project.holes, ui.elevations), features: activeFeatures(project) },
      { profile: activeProfile(project) },
    );
    return this.result;
  }
}

const OSM_MARGIN_DEGREES = 0.0035;

export class App {
  private readonly analysis = new AnalysisCache();
  private readonly map: MapController;
  private readonly documents = new DocumentView();
  private readonly elevation = new ElevationSampler(TERRAIN_TILES);
  private readonly pendingElevations = new Set<string>();
  private frame = 0;
  private saveTimer = 0;
  private storageWarned = false;
  private tab: Tab = 'holes';
  private lastProfileView = '';
  private lastSelected: string | null = null;

  constructor(private readonly store: Store) {
    this.map = new MapController(document.getElementById('map')!, store, {
      onGeometryCommitted: () => void this.refreshElevations(),
      onIgnoreFeature: (id) => this.ignore(id),
      onDeleteHazard: (id) => this.store.updateProject((p) => removeHazard(p, id)),
      toast: (message) => toast(message),
    });
    store.subscribe((state, previous) => this.onChange(state, previous));
    this.bindEvents();
  }

  get current(): CourseAnalysis {
    return this.analysis.get(this.store.state);
  }

  start(): void {
    this.render();
    this.map.setBasemap(this.store.state.ui.basemap);
    if (this.store.state.ui.layers.terrain3d) this.map.setTerrain(true);
    void this.refreshElevations();
    const params = new URLSearchParams(location.search);
    if (params.has('demo')) {
      void this.loadDemo(false);
    } else if (this.store.state.project.holes.length > 0 && !this.store.state.project.view) {
      this.map.fitCourse(this.current, false);
    }
  }

  // ---------------------------------------------------------------- render loop

  private onChange(state: AppState, previous: AppState): void {
    if (state.project !== previous.project) this.scheduleSave(state.project);
    if (
      state.ui.units !== previous.ui.units ||
      state.ui.basemap !== previous.ui.basemap ||
      state.ui.layers !== previous.ui.layers
    ) {
      savePrefs({ units: state.ui.units, basemap: state.ui.basemap, layers: state.ui.layers });
    }
    if (state.ui.basemap !== previous.ui.basemap) this.map.setBasemap(state.ui.basemap);
    if (state.ui.units !== previous.ui.units) this.map.setUnits(state.ui.units);
    if (state.ui.layers.terrain3d !== previous.ui.layers.terrain3d) {
      this.map.setTerrain(state.ui.layers.terrain3d);
    }
    if (state.ui.mode !== previous.ui.mode) this.map.cancelDraft();
    if (!this.frame) this.frame = requestAnimationFrame(() => this.render());
  }

  private render(): void {
    this.frame = 0;
    const state = this.store.state;
    const analysis = this.current;
    this.map.render(state, analysis);
    patch(
      document.getElementById('topbar'),
      renderTopbar(state, this.store.canUndo, this.store.canRedo),
    );
    const tabs = html`<nav class="tabs" role="tablist">
      ${(
        [
          ['holes', 'Holes'],
          ['site', 'Site'],
          ['profile', 'Assumptions'],
        ] as const
      ).map(
        ([id, label]) =>
          html`<button
            type="button"
            role="tab"
            data-action="tab"
            data-value="${id}"
            aria-selected="${String(this.tab === id)}"
          >
            ${label}${id === 'holes' && analysis.counts.critical ? html`<span class="badge badge-critical">${analysis.counts.critical}</span>` : null}
          </button>`,
      )}
    </nav>`;
    patch(document.getElementById('sidebar-tabs'), tabs);
    const body =
      this.tab === 'holes'
        ? renderHolesTab(state, analysis)
        : this.tab === 'site'
          ? renderSiteTab(state)
          : renderProfileTab(state);
    const bodyElement = document.getElementById('sidebar-body');
    if (this.tab !== 'profile' || this.lastProfileView !== String(body)) {
      patch(bodyElement, body);
      this.lastProfileView = this.tab === 'profile' ? String(body) : '';
    }
    patch(document.getElementById('map-controls'), renderMapControls(state));
    patch(document.getElementById('mode-banner'), renderModeBanner(state, analysis));
    document.body.dataset.mode = state.ui.mode;
    if (state.ui.selectedHoleId !== this.lastSelected) {
      this.lastSelected = state.ui.selectedHoleId;
      document
        .querySelector('[data-testid="hole-detail"]')
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // ---------------------------------------------------------------- persistence

  private scheduleSave(project: Project): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      if (!saveProject(project) && !this.storageWarned) {
        this.storageWarned = true;
        toast('Browser storage is full. Export the layout to keep your work.', 'error', 8000);
      }
    }, 400);
  }

  // ---------------------------------------------------------------- events

  private bindEvents(): void {
    document.body.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
      const menu = document.querySelector('[data-menu]');
      if (menu && !(event.target as HTMLElement).closest('[data-menu]'))
        menu.classList.remove('is-open');
      if (!target || (target as HTMLButtonElement).disabled) return;
      if (target.closest('[data-menu]') && target.dataset.action !== 'toggle-menu') {
        menu?.classList.remove('is-open');
      }
      void this.handleAction(target.dataset.action!, target);
    });
    document.body.addEventListener('change', (event) => {
      const target = event.target as HTMLInputElement | HTMLSelectElement;
      if (target.dataset.change) this.handleChange(target.dataset.change, target);
    });
    document.body.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      if (target.dataset.change !== 'profile-value') return;
      const slider = PROFILE_SLIDERS.find((s) => s.key === target.dataset.key);
      const output = document.querySelector(`[data-output="${target.dataset.key}"]`);
      if (slider && output) {
        output.textContent = sliderValueLabel(
          slider,
          Number(target.value),
          this.store.state.ui.units,
        );
      }
    });
    document.addEventListener('keydown', (event) => this.handleKey(event));
    this.bindSearch();
    window.addEventListener('resize', () => this.map.resize());
  }

  private bindSearch(): void {
    const form = document.getElementById('place-search') as HTMLFormElement | null;
    const list = document.getElementById('place-results');
    if (!form || !list) return;
    let places: Place[] = [];
    const hide = () => {
      list.hidden = true;
      list.innerHTML = '';
    };
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const query = String(new FormData(form).get('q') ?? '');
      if (query.trim().length < 2) return;
      list.hidden = false;
      list.innerHTML = '<li class="place-status">Searching…</li>';
      try {
        places = await searchPlaces(query);
        list.innerHTML = places.length
          ? places
              .map(
                (p, i) => html`<li><button type="button" data-place="${i}">${p.name}</button></li>`,
              )
              .join('')
          : '<li class="place-status">No places found.</li>';
      } catch {
        list.innerHTML = '<li class="place-status">Search is unavailable right now.</li>';
      }
    });
    list.addEventListener('click', (event) => {
      const index = (event.target as HTMLElement).closest<HTMLElement>('[data-place]')?.dataset
        .place;
      const place = index === undefined ? undefined : places[Number(index)];
      if (!place) return;
      this.map.goTo(place.bbox);
      hide();
    });
    form.addEventListener('focusout', (event) => {
      if (!form.contains(event.relatedTarget as Node | null)) setTimeout(hide, 150);
    });
  }

  private setMode(mode: Mode): void {
    if (mode === 'add-waypoint' && !this.store.state.ui.selectedHoleId) {
      toast('Select a hole first.');
      return;
    }
    if (this.tab !== 'holes' && mode !== 'draw-hazard') this.tab = 'holes';
    this.store.updateUi({ mode });
  }

  private async handleAction(action: string, target: HTMLElement): Promise<void> {
    const id = target.dataset.id ?? '';
    const value = target.dataset.value ?? '';
    switch (action) {
      case 'toggle-menu':
        target.closest('[data-menu]')?.classList.toggle('is-open');
        return;
      case 'tab':
        this.tab = value as Tab;
        this.render();
        return;
      case 'undo':
        this.store.undo();
        return;
      case 'redo':
        this.store.redo();
        return;
      case 'units':
        this.store.updateUi({ units: value as Units });
        return;
      case 'basemap':
        this.store.updateUi({ basemap: value as Basemap });
        return;
      case 'terrain3d':
        this.store.updateUi((ui) => ({
          layers: { ...ui.layers, terrain3d: !ui.layers.terrain3d },
        }));
        return;
      case 'mode':
        this.setMode(value as Mode);
        return;
      case 'select-hole':
        this.store.updateUi({ selectedHoleId: id, focusedConflictId: null, mode: 'select' });
        this.map.flyToHole(id, this.current);
        return;
      case 'zoom-hole':
        this.map.flyToHole(id, this.current);
        return;
      case 'focus-conflict': {
        const conflict = this.current.conflicts.find((c) => c.id === id);
        if (!conflict) return;
        const focused = this.store.state.ui.focusedConflictId === id;
        this.store.updateUi({
          focusedConflictId: focused ? null : id,
          selectedHoleId: this.store.state.ui.selectedHoleId ?? conflict.holeIds[0] ?? null,
        });
        if (!focused) this.map.flyToConflict(conflict);
        return;
      }
      case 'ignore-feature':
        this.ignore(id);
        return;
      case 'restore-feature':
        this.store.updateProject((p) => restoreFeature(p, id));
        return;
      case 'delete-hazard':
        this.store.updateProject((p) => removeHazard(p, id));
        return;
      case 'par':
        this.store.updateProject((p) => updateHole(p, id, { par: Number(value) }));
        return;
      case 'reverse-hole':
        this.store.updateProject((p) => reverseHole(p, id));
        return;
      case 'clear-waypoints':
        this.store.updateProject((p) => updateHole(p, id, { waypoints: [] }));
        return;
      case 'move-hole':
        this.store.updateProject((p) => moveHole(p, id, Number(value) as -1 | 1));
        return;
      case 'delete-hole':
        await this.deleteHole(id);
        return;
      case 'load-osm':
        await this.loadOsm();
        return;
      case 'open-report':
        this.openReport();
        return;
      case 'open-signs':
        this.openSigns();
        return;
      case 'export-geojson':
        this.exportGeoJson();
        return;
      case 'open-file':
        await this.openFile();
        return;
      case 'import-hazards':
        await this.importHazardFile();
        return;
      case 'load-demo':
        await this.loadDemo(true);
        return;
      case 'new-course':
        await this.newCourse();
        return;
      case 'shortcuts':
        await this.showShortcuts();
        return;
      case 'about':
        await this.showAbout();
        return;
    }
  }

  private handleChange(kind: string, target: HTMLInputElement | HTMLSelectElement): void {
    switch (kind) {
      case 'rename': {
        const name = target.value.trim() || 'Untitled course';
        this.store.updateProject((p) => (p.name === name ? p : { ...p, name }));
        return;
      }
      case 'hole-name': {
        const name = target.value.trim();
        const id = target.dataset.id!;
        this.store.updateProject((p) => {
          const hole = p.holes.find((h) => h.id === id);
          if (!hole || (hole.name ?? '') === name) return p;
          const { name: _old, ...rest } = hole;
          return updateHole(
            { ...p, holes: p.holes.map((h) => (h.id === id ? rest : h)) },
            id,
            name ? { name } : {},
          );
        });
        return;
      }
      case 'profile':
        this.setProfile(target.value as ProfileId);
        return;
      case 'profile-value': {
        const key = target.dataset.key as keyof SafetyProfile;
        const value = Number(target.value);
        this.store.updateProject((p) => {
          const base = activeProfile(p);
          return {
            ...p,
            profileId: 'custom',
            customProfile: { ...base, id: 'custom', name: 'Custom', [key]: value },
          };
        });
        return;
      }
      case 'hazard-category':
        this.store.updateUi({ hazardCategory: target.value as FeatureCategory });
        return;
      case 'layer-category': {
        const category = target.dataset.value as FeatureCategory;
        const checked = (target as HTMLInputElement).checked;
        this.store.updateUi((ui) => ({
          layers: { ...ui.layers, categories: { ...ui.layers.categories, [category]: checked } },
        }));
        return;
      }
      case 'layer-envelopes':
      case 'layer-clearance': {
        const key = kind === 'layer-envelopes' ? 'envelopes' : 'clearance';
        const checked = (target as HTMLInputElement).checked;
        this.store.updateUi((ui) => ({ layers: { ...ui.layers, [key]: checked } }));
        return;
      }
    }
  }

  private setProfile(profileId: ProfileId): void {
    this.store.updateProject((p) => {
      if (p.profileId === profileId) return p;
      if (profileId === 'custom') {
        const base = p.customProfile ?? {
          ...activeProfile(p),
          id: 'custom',
          name: 'Custom',
          description: 'Custom assumptions set by the designer.',
        };
        return { ...p, profileId, customProfile: base };
      }
      return { ...p, profileId };
    });
    if (profileId === 'custom' && this.tab !== 'profile') {
      this.tab = 'profile';
      this.render();
    } else if (profileId !== 'custom') {
      toast(`Profile: ${getProfile(profileId).name}`);
    }
  }

  private handleKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName) || target.isContentEditable;
    const mod = event.ctrlKey || event.metaKey;
    if (event.key === 'Escape') {
      if (this.documents.isOpen) this.documents.close();
      else if (this.store.state.ui.mode !== 'select') this.store.updateUi({ mode: 'select' });
      else if (this.store.state.ui.focusedConflictId)
        this.store.updateUi({ focusedConflictId: null });
      else this.store.updateUi({ selectedHoleId: null });
      return;
    }
    if (typing || this.documents.isOpen) return;
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) this.store.redo();
      else this.store.undo();
      return;
    }
    if (mod && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      this.store.redo();
      return;
    }
    if (mod) return;
    const { mode, selectedHoleId } = this.store.state.ui;
    if (event.key === 'Enter' && mode === 'draw-hazard') {
      this.map.finishDraft();
      return;
    }
    if (event.key === 'Backspace' && mode !== 'select' && this.map.undoDraftPoint()) {
      event.preventDefault();
      return;
    }
    const holes = this.current.holes;
    const index = holes.findIndex((h) => h.hole.id === selectedHoleId);
    switch (event.key.toLowerCase()) {
      case 'h':
        this.setMode('add-hole');
        break;
      case 'w':
        this.setMode('add-waypoint');
        break;
      case 'd':
        this.setMode('draw-hazard');
        break;
      case 'r':
        this.openReport();
        break;
      case 'delete':
      case 'backspace':
        if (selectedHoleId) void this.deleteHole(selectedHoleId);
        break;
      case ']':
      case '[': {
        if (holes.length === 0) return;
        const step = event.key === ']' ? 1 : -1;
        const next = holes[(index + step + holes.length) % holes.length] ?? holes[0]!;
        this.store.updateUi({ selectedHoleId: next.hole.id, focusedConflictId: null });
        this.map.flyToHole(next.hole.id, this.current);
        break;
      }
      case '?':
        void this.showShortcuts();
        break;
    }
  }

  // ---------------------------------------------------------------- actions

  private ignore(id: string): void {
    this.store.updateProject((p) => ignoreFeature(p, id));
    this.store.updateUi({ focusedConflictId: null });
    toast('Feature left out of the checks. Restore it from the Site tab.');
  }

  private async deleteHole(id: string): Promise<void> {
    const hole = this.store.state.project.holes.find((h) => h.id === id);
    if (!hole) return;
    const ok = await confirmDialog(
      `Delete hole ${hole.number}?`,
      html`<p>Later holes are renumbered. You can undo this.</p>`,
      'Delete hole',
      'danger',
    );
    if (!ok) return;
    this.store.updateProject((p) => removeHole(p, id));
    this.store.updateUi({ selectedHoleId: null, focusedConflictId: null });
  }

  private osmArea(): BBox {
    const positions = allPositions(this.store.state.project);
    if (positions.length === 0) return this.map.viewBounds();
    const lngs = positions.map((p) => p[0]);
    const lats = positions.map((p) => p[1]);
    const margin = OSM_MARGIN_DEGREES;
    const lngMargin =
      margin / Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
    return [
      Math.min(...lngs) - lngMargin,
      Math.min(...lats) - margin,
      Math.max(...lngs) + lngMargin,
      Math.max(...lats) + margin,
    ];
  }

  private async loadOsm(): Promise<void> {
    const bbox = this.osmArea();
    this.store.updateUi({ osmStatus: 'loading', osmMessage: null });
    try {
      const features = await fetchSiteFeatures(bbox, {
        ...(import.meta.env.VITE_OVERPASS_URL
          ? { endpoint: import.meta.env.VITE_OVERPASS_URL }
          : {}),
      });
      this.store.updateProject((p) => ({
        ...p,
        osm: { features, fetchedAt: new Date().toISOString(), bbox },
      }));
      this.store.updateUi({
        osmStatus: 'idle',
        osmMessage: `${features.length} features loaded from OpenStreetMap.`,
      });
      toast(`${features.length} features loaded from OpenStreetMap.`, 'success');
    } catch (error) {
      const message =
        error instanceof OverpassError
          ? error.message
          : 'Could not reach OpenStreetMap. Check your connection and try again.';
      this.store.updateUi({ osmStatus: 'error', osmMessage: message });
      toast(message, 'error');
    }
  }

  private async refreshElevations(): Promise<void> {
    const { project, ui } = this.store.state;
    const wanted = project.holes
      .flatMap((h) => [h.tee, h.basket])
      .filter(
        (p) => !(elevationKey(p) in ui.elevations) && !this.pendingElevations.has(elevationKey(p)),
      );
    if (wanted.length === 0) return;
    for (const p of wanted) this.pendingElevations.add(elevationKey(p));
    const results = await Promise.all(
      wanted.map(async (p) => [elevationKey(p), await this.elevation.sample(p)] as const),
    );
    const found = Object.fromEntries(
      results.filter((r): r is readonly [string, number] => r[1] !== null),
    );
    for (const p of wanted) this.pendingElevations.delete(elevationKey(p));
    if (Object.keys(found).length > 0) {
      this.store.updateUi((current) => ({ elevations: { ...current.elevations, ...found } }));
    }
  }

  private reportFeatures() {
    return activeFeatures(this.store.state.project);
  }

  private openReport(): void {
    const { project, ui } = this.store.state;
    if (project.holes.length === 0) {
      toast('Add at least one hole first.');
      return;
    }
    const markup = buildReportHtml({
      project,
      analysis: this.current,
      features: this.reportFeatures(),
      units: ui.units,
      build: BUILD,
    });
    this.documents.open('report', `Safety report · ${project.name}`, markup);
  }

  private openSigns(): void {
    const { project, ui } = this.store.state;
    if (project.holes.length === 0) return;
    const analysis = this.current;
    const features = this.reportFeatures();
    const slug = fileSlug(project.name);
    const pages = analysis.holes
      .map((hole) => {
        const svg = buildTeeSignSvg(hole, {
          courseName: project.name,
          analysis,
          features,
          units: ui.units,
        });
        return html`<figure class="sign-page">
          ${raw(svg)}
          <figcaption>
            Hole ${hole.hole.number}
            <button
              type="button"
              class="btn btn-small"
              data-doc="download-svg"
              data-file="${slug}-hole-${hole.hole.number}.svg"
            >
              ${raw(ICONS.download)}SVG
            </button>
          </figcaption>
        </figure>`;
      })
      .join('');
    this.documents.open('signs', `Tee signs · ${project.name}`, pages);
  }

  private exportGeoJson(): void {
    const { project } = this.store.state;
    const collection = exportProject(project, this.current, { appVersion: versionLabel() });
    download(
      `${fileSlug(project.name)}.throwzone.geojson`,
      `${JSON.stringify(collection, null, 2)}\n`,
      'application/geo+json',
    );
    toast('Layout exported as GeoJSON.', 'success');
  }

  private async openFile(): Promise<void> {
    const file = await pickTextFile('.geojson,.json,application/geo+json,application/json');
    if (!file) return;
    try {
      const parsed = JSON.parse(file.text) as unknown;
      if (!isProjectFile(parsed)) {
        toast('That file has no Throwzone holes. Use “Import hazards” for other GeoJSON.', 'error');
        return;
      }
      const project = importProject(parsed);
      this.store.replaceProject(project);
      this.store.updateUi({ selectedHoleId: null, focusedConflictId: null, mode: 'select' });
      this.map.fitCourse(this.current);
      void this.refreshElevations();
      toast(`Opened ${project.name}.`, 'success');
    } catch (error) {
      toast(error instanceof ImportError ? error.message : 'The file is not valid JSON.', 'error');
    }
  }

  private async importHazardFile(): Promise<void> {
    const file = await pickTextFile('.geojson,.json,application/geo+json,application/json');
    if (!file) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.text);
    } catch {
      toast('The file is not valid JSON.', 'error');
      return;
    }
    const result = await showDialog({
      title: 'Import hazards',
      body: html`<p>
          Features from <strong>${file.name}</strong> are added as hazards. Features with a
          <code>category</code> property keep it; choose a type for the rest.
        </p>
        <label class="field"
          ><span>Type</span
          ><select name="category">
            ${FEATURE_CATEGORIES.map((c) => html`<option value="${c}" ${c === 'boundary' ? 'selected' : ''}>${CATEGORY_INFO[c].label}</option>`)}
          </select></label
        >`,
      actions: [
        { label: 'Cancel', value: 'cancel' },
        { label: 'Import', value: 'import', variant: 'primary' },
      ],
    });
    if (result.value !== 'import') return;
    try {
      const category = (result.form?.get('category') as FeatureCategory | null) ?? 'boundary';
      const hazards = importHazards(parsed, category);
      this.store.updateProject((p) => ({ ...p, hazards: [...p.hazards, ...hazards] }));
      toast(`${hazards.length} hazard${hazards.length === 1 ? '' : 's'} imported.`, 'success');
    } catch (error) {
      toast(error instanceof ImportError ? error.message : 'Could not import that file.', 'error');
    }
  }

  private async loadDemo(confirmFirst: boolean): Promise<void> {
    if (confirmFirst && this.store.state.project.holes.length > 0) {
      const ok = await confirmDialog(
        'Load the demo course?',
        html`<p>
          This replaces the current layout. Export it first if you want to keep it, or undo
          afterwards.
        </p>`,
        'Load demo',
      );
      if (!ok) return;
    }
    try {
      const project = await loadDemoProject();
      this.store.replaceProject(project);
      this.store.updateUi({ selectedHoleId: null, focusedConflictId: null, mode: 'select' });
      this.tab = 'holes';
      this.map.fitCourse(this.current, confirmFirst);
      void this.refreshElevations();
    } catch {
      toast('The demo course could not be loaded.', 'error');
    }
  }

  private async newCourse(): Promise<void> {
    if (this.store.state.project.holes.length > 0) {
      const ok = await confirmDialog(
        'Start a new course?',
        html`<p>The current layout is cleared. You can undo this, or export it first.</p>`,
        'Start new course',
        'danger',
      );
      if (!ok) return;
    }
    const view = this.store.state.project.view;
    this.store.replaceProject({ ...emptyProject(), view });
    this.store.updateUi({ selectedHoleId: null, focusedConflictId: null, mode: 'add-hole' });
  }

  private async showShortcuts(): Promise<void> {
    const rows: [string, string][] = [
      ['H', 'Add a hole: click tee, then basket'],
      ['W', 'Add a dogleg to the selected hole'],
      ['D', 'Draw a hazard'],
      ['Enter', 'Finish a hazard drawing'],
      ['Backspace', 'Remove the last point while drawing'],
      ['[ and ]', 'Previous or next hole'],
      ['Delete', 'Delete the selected hole'],
      ['R', 'Open the safety report'],
      ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'],
      ['Alt+click', 'Remove a dogleg point'],
      ['Esc', 'Stop drawing, close, or deselect'],
    ];
    await showDialog({
      title: 'Keyboard shortcuts',
      body: html`<table class="shortcuts">
        ${rows.map(
          ([key, text]) =>
            html`<tr>
              <td><kbd>${key}</kbd></td>
              <td>${text}</td>
            </tr>`,
        )}
      </table>`,
      actions: [{ label: 'Close', value: 'close', variant: 'primary' }],
    });
  }

  private async showAbout(): Promise<void> {
    await showDialog({
      title: 'About Throwzone',
      body: html`<p>
          Throwzone checks a planned disc golf layout for conflicts with paths, playgrounds, roads,
          parking, buildings, property lines and other fairways, before any tee pad is poured.
        </p>
        <dl class="about-build">
          <dt>Version</dt>
          <dd data-testid="build-version">${versionLabel()}</dd>
          <dt>Build</dt>
          <dd>${buildLabel()}</dd>
          <dt>Built</dt>
          <dd>${new Date(BUILD.date).toUTCString()}</dd>
          <dt>Channel</dt>
          <dd>${BUILD.channel}</dd>
        </dl>
        <p class="muted small">
          Web app licensed AGPL-3.0; geometry library licensed MIT. Map data © OpenStreetMap
          contributors. Elevation from Mapzen Terrain Tiles on AWS Open Data.
        </p>
        <p>
          <a href="https://github.com/lobojoel2003/Throwzone" target="_blank" rel="noopener"
            >Source code and documentation</a
          >
        </p>`,
      actions: [{ label: 'Close', value: 'close', variant: 'primary' }],
    });
  }
}
