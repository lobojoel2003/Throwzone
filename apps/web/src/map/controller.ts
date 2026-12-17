import {
  CATEGORY_INFO,
  formatDistance,
  haversineDistance,
  type Conflict,
  type CourseAnalysis,
  type FeatureCategory,
  type Geometry,
  type LngLat,
  type SiteFeature,
} from '@throwzone/geometry';
import {
  AttributionControl,
  GeolocateControl,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import {
  addHazard,
  addHole,
  insertWaypoint,
  makeId,
  moveWaypoint,
  updateHole,
} from '../state/project';
import type { Store } from '../state/store';
import type { AppState, Basemap, Mode } from '../state/types';
import { escapeHtml } from '../ui/dom';
import { ICONS } from '../ui/icons';
import { BASEMAP_LAYERS, createStyle } from './style';
import {
  CONFLICT_LAYERS,
  HOLE_HIT_LAYERS,
  installOverlay,
  SITE_LAYERS,
  type SourceId,
} from './layers';

setWorkerUrl(workerUrl);

const POINT_CATEGORIES: ReadonlySet<FeatureCategory> = new Set(['amenity']);
const LINE_CATEGORIES: ReadonlySet<FeatureCategory> = new Set(['path', 'road', 'boundary']);

type Collection = { type: 'FeatureCollection'; features: unknown[] };

export interface MapCallbacks {
  /** Called after markers move, so elevations can be refreshed. */
  onGeometryCommitted(): void;
  onIgnoreFeature(id: string): void;
  onDeleteHazard(id: string): void;
  toast(message: string): void;
}

function feature(geometry: Geometry, properties: Record<string, unknown>) {
  return { type: 'Feature' as const, geometry, properties };
}

function boundsOf(positions: LngLat[]): LngLatBounds | null {
  if (positions.length === 0) return null;
  const bounds = new LngLatBounds(positions[0]!, positions[0]!);
  for (const p of positions) bounds.extend(p);
  return bounds;
}

function geometryPositions(geometry: Geometry): LngLat[] {
  switch (geometry.type) {
    case 'Point':
      return [[geometry.coordinates[0], geometry.coordinates[1]]];
    case 'MultiPoint':
    case 'LineString':
      return geometry.coordinates.map((p) => [p[0], p[1]]);
    case 'MultiLineString':
    case 'Polygon':
      return geometry.coordinates.flat().map((p) => [p[0], p[1]]);
    case 'MultiPolygon':
      return geometry.coordinates.flat(2).map((p) => [p[0], p[1]]);
  }
}

/** Owns the MapLibre map: rendering, markers, drawing tools and map clicks. */
export class MapController {
  readonly map: MapLibreMap;
  private ready = false;
  private readonly markers = new Map<string, Marker>();
  private draft: LngLat[] = [];
  private cursor: LngLat | null = null;
  private readonly cursorLabel: Marker;
  private dragging = false;
  private lastState: AppState | null = null;
  private lastAnalysis: CourseAnalysis | null = null;
  private popup: Popup | null = null;
  private readonly scale: ScaleControl;

  constructor(
    container: HTMLElement,
    private readonly store: Store,
    private readonly callbacks: MapCallbacks,
  ) {
    const { project, ui } = store.state;
    const view = project.view;
    this.map = new MapLibreMap({
      container,
      style: createStyle(ui.basemap),
      center: view?.center ?? [-96, 39],
      zoom: view?.zoom ?? 3.4,
      bearing: view?.bearing ?? 0,
      pitch: view?.pitch ?? 0,
      maxZoom: 21,
      attributionControl: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    this.map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    this.map.addControl(
      new GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        fitBoundsOptions: { maxZoom: 17 },
      }),
      'top-right',
    );
    this.scale = new ScaleControl({ unit: ui.units, maxWidth: 120 });
    this.map.addControl(this.scale, 'bottom-right');
    this.map.addControl(
      new AttributionControl({
        compact: true,
        customAttribution:
          'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL)',
      }),
      'bottom-right',
    );

    const label = document.createElement('div');
    label.className = 'tz-cursor-label';
    this.cursorLabel = new Marker({ element: label, anchor: 'left', offset: [14, 0] });

    this.map.on('load', () => {
      installOverlay(this.map);
      // Start with the attribution collapsed to its (i) button; it stays one click away.
      container
        .querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show')
        ?.classList.remove('maplibregl-compact-show');
      this.ready = true;
      container.dataset.ready = 'true';
      if (this.lastState) this.render(this.lastState, this.lastAnalysis);
    });
    this.map.on('click', (event) => this.handleClick(event));
    this.map.on('dblclick', (event) => this.handleDoubleClick(event));
    this.map.on('mousemove', (event) => this.handleMove(event));
    this.map.on('moveend', () => this.rememberView());
    for (const id of [...HOLE_HIT_LAYERS, ...CONFLICT_LAYERS, ...SITE_LAYERS]) {
      this.map.on('mouseenter', id, () => this.setHoverCursor(true));
      this.map.on('mouseleave', id, () => this.setHoverCursor(false));
    }
  }

  // ---------------------------------------------------------------- rendering

  render(state: AppState, analysis: CourseAnalysis | null): void {
    this.lastState = state;
    this.lastAnalysis = analysis;
    if (!this.ready) return;
    const { project, ui } = state;

    this.setSource('tz-site', {
      type: 'FeatureCollection',
      features: [...project.osm.features, ...project.hazards]
        .filter(
          (f) => ui.layers.categories[f.category] && !project.ignoredFeatureIds.includes(f.id),
        )
        .map((f) =>
          feature(f.geometry, {
            id: f.id,
            category: f.category,
            name: f.name ?? '',
            source: f.source ?? '',
          }),
        ),
    });

    const zones: unknown[] = [];
    const lines: unknown[] = [];
    for (const hole of analysis?.holes ?? []) {
      const props = {
        holeId: hole.hole.id,
        number: hole.hole.number,
        status: hole.status,
        selected: hole.hole.id === ui.selectedHoleId,
      };
      if (ui.layers.envelopes) {
        if (ui.layers.clearance)
          zones.push(feature(hole.geometry.clearance, { ...props, zone: 'clearance' }));
        zones.push(feature(hole.geometry.spread, { ...props, zone: 'spread' }));
        zones.push(feature(hole.geometry.landing, { ...props, zone: 'landing' }));
      }
      lines.push(feature(hole.geometry.centerline, props));
    }
    this.setSource('tz-zones', { type: 'FeatureCollection', features: zones });
    this.setSource('tz-lines', { type: 'FeatureCollection', features: lines });

    const selectedConflicts = new Set(
      analysis?.holes.find((h) => h.hole.id === ui.selectedHoleId)?.conflictIds ?? [],
    );
    this.setSource('tz-conflicts', {
      type: 'FeatureCollection',
      features: (analysis?.conflicts ?? [])
        .filter((c) => !ui.selectedHoleId || selectedConflicts.has(c.id) || c.severity !== 'notice')
        .map((c) =>
          feature(c.geometry, {
            id: c.id,
            severity: c.severity,
            kind: c.kind,
            focused: c.id === ui.focusedConflictId,
          }),
        )
        .reverse(),
    });

    this.renderMarkers(state, analysis);
    this.renderDraft(ui.mode);
    this.map.getCanvasContainer().dataset.mode = ui.mode;
  }

  private setSource(id: SourceId, data: Collection): void {
    (this.map.getSource(id) as GeoJSONSource | undefined)?.setData(
      data as Parameters<GeoJSONSource['setData']>[0],
    );
  }

  private renderMarkers(state: AppState, analysis: CourseAnalysis | null): void {
    if (this.dragging) return;
    const { project, ui } = state;
    const statusById = new Map(analysis?.holes.map((h) => [h.hole.id, h.status]) ?? []);
    const wanted = new Set<string>();
    const draggable = ui.mode === 'select';

    for (const hole of project.holes) {
      const status = statusById.get(hole.id) ?? 'clear';
      const isSelected = hole.id === ui.selectedHoleId;
      const teeKey = `${hole.id}:tee`;
      const basketKey = `${hole.id}:basket`;
      wanted.add(teeKey).add(basketKey);
      const tee = this.ensureMarker(
        teeKey,
        () => this.markerElement('tee'),
        (position) =>
          this.store.updateProject((p) => updateHole(p, hole.id, { tee: position }), {
            record: false,
          }),
      );
      this.decorate(tee, hole.id, status, isSelected, String(hole.number), draggable);
      tee.setLngLat(hole.tee);
      const basket = this.ensureMarker(
        basketKey,
        () => this.markerElement('basket'),
        (position) =>
          this.store.updateProject((p) => updateHole(p, hole.id, { basket: position }), {
            record: false,
          }),
      );
      this.decorate(basket, hole.id, status, isSelected, '', draggable);
      basket.setLngLat(hole.basket);

      (hole.waypoints ?? []).forEach((waypoint, index) => {
        const key = `${hole.id}:wp:${index}`;
        wanted.add(key);
        const marker = this.ensureMarker(
          key,
          () => this.markerElement('waypoint'),
          (position) =>
            this.store.updateProject((p) => moveWaypoint(p, hole.id, index, position), {
              record: false,
            }),
        );
        this.decorate(marker, hole.id, status, isSelected, '', draggable);
        marker.getElement().hidden = !isSelected;
        marker.setLngLat(waypoint);
      });
    }
    for (const [key, marker] of this.markers) {
      if (!wanted.has(key)) {
        marker.remove();
        this.markers.delete(key);
      }
    }
  }

  private markerElement(kind: 'tee' | 'basket' | 'waypoint'): HTMLElement {
    const element = document.createElement('div');
    element.className = `tz-marker tz-${kind}`;
    if (kind === 'basket') element.innerHTML = ICONS.basket;
    if (kind === 'tee') element.innerHTML = '<span></span>';
    return element;
  }

  private decorate(
    marker: Marker,
    holeId: string,
    status: string,
    isSelected: boolean,
    label: string,
    draggable: boolean,
  ): void {
    const element = marker.getElement();
    element.dataset.holeId = holeId;
    element.dataset.status = status;
    element.classList.toggle('is-selected', isSelected);
    const span = element.querySelector('span');
    if (span && span.textContent !== label) span.textContent = label;
    if (marker.isDraggable() !== draggable) marker.setDraggable(draggable);
  }

  private ensureMarker(
    key: string,
    create: () => HTMLElement,
    onDrag: (position: LngLat) => void,
  ): Marker {
    const existing = this.markers.get(key);
    if (existing) return existing;
    const element = create();
    element.dataset.key = key;
    const marker = new Marker({ element, draggable: true }).setLngLat([0, 0]).addTo(this.map);
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      const holeId = element.dataset.holeId;
      if (holeId && this.store.state.ui.mode === 'select') {
        this.store.updateUi({ selectedHoleId: holeId, focusedConflictId: null });
      }
    });
    if (key.includes(':wp:')) {
      element.title = 'Dogleg point. Drag to move; Alt-click to remove.';
      element.addEventListener('click', (event) => {
        if (!event.altKey) return;
        const [holeId, , index] = key.split(':');
        this.store.updateProject((p) => {
          const hole = p.holes.find((h) => h.id === holeId);
          if (!hole?.waypoints) return p;
          return updateHole(p, hole.id, {
            waypoints: hole.waypoints.filter((_, i) => i !== Number(index)),
          });
        });
      });
    }
    marker.on('dragstart', () => {
      this.dragging = true;
      this.store.checkpoint();
    });
    marker.on('drag', () => {
      const { lng, lat } = marker.getLngLat();
      onDrag([lng, lat]);
    });
    marker.on('dragend', () => {
      this.dragging = false;
      const { lng, lat } = marker.getLngLat();
      onDrag([lng, lat]);
      this.callbacks.onGeometryCommitted();
    });
    this.markers.set(key, marker);
    return marker;
  }

  private renderDraft(mode: Mode): void {
    const features: unknown[] = [];
    const points = [...this.draft];
    if (this.cursor && (mode === 'add-hole' || mode === 'draw-hazard') && points.length > 0) {
      points.push(this.cursor);
    }
    const category = this.store.state.ui.hazardCategory;
    const polygonal = mode === 'draw-hazard' && !LINE_CATEGORIES.has(category);
    if (points.length >= 3 && polygonal) {
      features.push(feature({ type: 'Polygon', coordinates: [[...points, points[0]!]] }, {}));
    } else if (points.length >= 2) {
      features.push(feature({ type: 'LineString', coordinates: points }, {}));
    }
    for (const p of this.draft) features.push(feature({ type: 'Point', coordinates: p }, {}));
    this.setSource('tz-draft', { type: 'FeatureCollection', features });
  }

  // ---------------------------------------------------------------- interaction

  private setHoverCursor(hovering: boolean): void {
    if (this.store.state.ui.mode !== 'select') return;
    this.map.getCanvas().style.cursor = hovering ? 'pointer' : '';
  }

  /** Abandon any half-drawn hole or hazard. */
  cancelDraft(): void {
    this.draft = [];
    this.cursor = null;
    this.cursorLabel.remove();
    this.map.doubleClickZoom.enable();
    if (this.lastState) this.renderDraft(this.lastState.ui.mode);
  }

  /** Finish a hazard drawing with the vertices placed so far. */
  finishDraft(): void {
    const { mode, hazardCategory } = this.store.state.ui;
    if (mode !== 'draw-hazard') return;
    const line = LINE_CATEGORIES.has(hazardCategory);
    const needed = line ? 2 : 3;
    if (this.draft.length < needed) {
      this.callbacks.toast(`Place at least ${needed} points, then press Enter or double-click.`);
      return;
    }
    const geometry: Geometry = line
      ? { type: 'LineString', coordinates: this.draft }
      : { type: 'Polygon', coordinates: [[...this.draft, this.draft[0]!]] };
    this.commitHazard(geometry, hazardCategory);
  }

  /** Remove the last vertex of a drawing in progress. */
  undoDraftPoint(): boolean {
    if (this.draft.length === 0) return false;
    this.draft.pop();
    if (this.lastState) this.renderDraft(this.lastState.ui.mode);
    return true;
  }

  get hasDraft(): boolean {
    return this.draft.length > 0;
  }

  private commitHazard(geometry: Geometry, category: FeatureCategory): void {
    const hazard: SiteFeature = {
      id: makeId('hazard'),
      category,
      name: `${CATEGORY_INFO[category].singular} (drawn)`,
      geometry,
      source: 'user',
    };
    this.store.updateProject((p) => addHazard(p, hazard));
    this.cancelDraft();
    this.callbacks.toast(`${CATEGORY_INFO[category].singular} added.`);
  }

  private handleClick(event: MapMouseEvent): void {
    const position: LngLat = [event.lngLat.lng, event.lngLat.lat];
    const { mode, selectedHoleId, hazardCategory } = this.store.state.ui;
    switch (mode) {
      case 'add-hole': {
        if (this.draft.length === 0) {
          this.draft = [position];
          this.renderDraft(mode);
          return;
        }
        const tee = this.draft[0]!;
        if (haversineDistance(tee, position) < 5) {
          this.callbacks.toast('Place the basket at least 5 m from the tee.');
          return;
        }
        let createdId = '';
        this.store.updateProject((p) => {
          const result = addHole(p, tee, position);
          createdId = result.hole.id;
          return result.project;
        });
        this.store.updateUi({ selectedHoleId: createdId, focusedConflictId: null });
        this.cancelDraft();
        this.callbacks.onGeometryCommitted();
        return;
      }
      case 'add-waypoint': {
        if (!selectedHoleId) {
          this.callbacks.toast('Select a hole first.');
          return;
        }
        this.store.updateProject((p) => insertWaypoint(p, selectedHoleId, position));
        this.store.updateUi({ mode: 'select' });
        return;
      }
      case 'draw-hazard': {
        if (POINT_CATEGORIES.has(hazardCategory)) {
          this.commitHazard({ type: 'Point', coordinates: position }, hazardCategory);
          return;
        }
        const first = this.draft[0];
        if (
          first &&
          !LINE_CATEGORIES.has(hazardCategory) &&
          this.draft.length >= 3 &&
          this.pixelDistance(first, position) < 10
        ) {
          this.finishDraft();
          return;
        }
        this.draft.push(position);
        this.map.doubleClickZoom.disable();
        this.renderDraft(mode);
        return;
      }
      case 'select':
        this.selectAt(event);
    }
  }

  private pixelDistance(a: LngLat, b: LngLat): number {
    const pa = this.map.project(a);
    const pb = this.map.project(b);
    return Math.hypot(pa.x - pb.x, pa.y - pb.y);
  }

  private handleDoubleClick(event: MapMouseEvent): void {
    if (this.store.state.ui.mode !== 'draw-hazard') return;
    event.preventDefault();
    // The second click of the double-click already added a vertex; drop the duplicate.
    const last = this.draft[this.draft.length - 1];
    const previous = this.draft[this.draft.length - 2];
    if (last && previous && this.pixelDistance(last, previous) < 4) this.draft.pop();
    this.finishDraft();
  }

  private handleMove(event: MapMouseEvent): void {
    const { mode, units } = this.store.state.ui;
    if (mode !== 'add-hole' && mode !== 'draw-hazard') return;
    this.cursor = [event.lngLat.lng, event.lngLat.lat];
    this.renderDraft(mode);
    const label = this.cursorLabel.getElement();
    if (mode === 'add-hole' && this.draft[0]) {
      label.textContent = formatDistance(haversineDistance(this.draft[0], this.cursor), units);
      this.cursorLabel.setLngLat(this.cursor).addTo(this.map);
    } else {
      this.cursorLabel.remove();
    }
  }

  private selectAt(event: MapMouseEvent): void {
    const box: [[number, number], [number, number]] = [
      [event.point.x - 4, event.point.y - 4],
      [event.point.x + 4, event.point.y + 4],
    ];
    const conflictHit = this.map.queryRenderedFeatures(box, { layers: CONFLICT_LAYERS })[0];
    const conflictId = conflictHit?.properties?.id as string | undefined;
    if (conflictId) {
      const conflict = this.lastAnalysis?.conflicts.find((c) => c.id === conflictId);
      this.store.updateUi({
        focusedConflictId: conflictId,
        selectedHoleId: conflict?.holeIds[0] ?? this.store.state.ui.selectedHoleId,
      });
      return;
    }
    const siteHit = this.map.queryRenderedFeatures(box, { layers: SITE_LAYERS })[0];
    const holeHit = this.map.queryRenderedFeatures(box, { layers: HOLE_HIT_LAYERS })[0];
    if (siteHit && !holeHit) {
      this.showFeaturePopup(event, siteHit.properties ?? {});
      return;
    }
    const holeId = holeHit?.properties?.holeId as string | undefined;
    this.store.updateUi({ selectedHoleId: holeId ?? null, focusedConflictId: null });
  }

  private showFeaturePopup(event: MapMouseEvent, properties: Record<string, unknown>): void {
    const id = String(properties.id ?? '');
    const category = properties.category as FeatureCategory;
    const info = CATEGORY_INFO[category];
    if (!info) return;
    const isHazard = properties.source !== 'osm';
    const name = typeof properties.name === 'string' && properties.name ? properties.name : null;
    const osmLink = id.startsWith('osm/')
      ? `<a href="https://www.openstreetmap.org/${escapeHtml(id.slice(4))}" target="_blank" rel="noopener">View on OpenStreetMap</a>`
      : '';
    const element = document.createElement('div');
    element.className = 'tz-popup';
    element.innerHTML = `
      <div class="tz-popup-kind">${escapeHtml(info.singular)}</div>
      ${name ? `<div class="tz-popup-name">${escapeHtml(name)}</div>` : ''}
      <div class="tz-popup-meta">${isHazard ? 'Added by you' : 'From OpenStreetMap'} ${osmLink}</div>
      <div class="tz-popup-actions">
        ${
          isHazard
            ? '<button type="button" class="btn btn-small btn-danger" data-popup="delete">Delete</button>'
            : '<button type="button" class="btn btn-small" data-popup="ignore">Ignore in checks</button>'
        }
      </div>`;
    element.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement).closest<HTMLElement>('[data-popup]')?.dataset.popup;
      if (action === 'ignore') this.callbacks.onIgnoreFeature(id);
      if (action === 'delete') this.callbacks.onDeleteHazard(id);
      if (action) this.popup?.remove();
    });
    this.popup?.remove();
    this.popup = new Popup({ closeButton: true, maxWidth: '260px', className: 'tz-popup-wrap' })
      .setLngLat(event.lngLat)
      .setDOMContent(element)
      .addTo(this.map);
  }

  private rememberView(): void {
    const center = this.map.getCenter();
    const view = {
      center: [center.lng, center.lat] as LngLat,
      zoom: this.map.getZoom(),
      bearing: this.map.getBearing(),
      pitch: this.map.getPitch(),
    };
    // The view is saved with the project but is not an undoable edit.
    this.store.updateProject((p) => ({ ...p, view }), { record: false });
  }

  // ---------------------------------------------------------------- camera & style

  setBasemap(basemap: Basemap): void {
    const apply = () => {
      for (const [kind, layers] of Object.entries(BASEMAP_LAYERS)) {
        for (const id of layers) {
          if (this.map.getLayer(id)) {
            this.map.setLayoutProperty(id, 'visibility', kind === basemap ? 'visible' : 'none');
          }
        }
      }
      const plan = basemap === 'plan';
      if (this.map.getLayer('site-fill')) {
        this.map.setPaintProperty('site-fill', 'fill-opacity', plan ? 0.45 : 0.22);
      }
    };
    if (this.map.isStyleLoaded()) apply();
    else this.map.once('load', apply);
  }

  setTerrain(enabled: boolean): void {
    const apply = () => {
      this.map.setTerrain(enabled ? { source: 'dem', exaggeration: 1.4 } : null);
      if (enabled && this.map.getPitch() < 30) this.map.easeTo({ pitch: 55, duration: 800 });
      if (!enabled && this.map.getPitch() > 0) this.map.easeTo({ pitch: 0, duration: 600 });
    };
    if (this.map.isStyleLoaded()) apply();
    else this.map.once('load', apply);
  }

  setUnits(units: 'metric' | 'imperial'): void {
    this.scale.setUnit(units);
  }

  fitPositions(positions: LngLat[], options: { maxZoom?: number; animate?: boolean } = {}): void {
    const bounds = boundsOf(positions);
    if (!bounds) return;
    this.map.fitBounds(bounds, {
      padding: { top: 80, bottom: 80, left: 80, right: 80 },
      maxZoom: options.maxZoom ?? 18,
      duration: options.animate === false ? 0 : 900,
    });
  }

  /** Frame every hole's whole envelope, not just its tee and basket. */
  fitCourse(analysis: CourseAnalysis, animate = true): void {
    const positions = analysis.holes.flatMap((h) => geometryPositions(h.geometry.envelope));
    if (positions.length > 0) this.fitPositions(positions, { animate, maxZoom: 18.5 });
  }

  /** Move the camera to a place found by search. */
  goTo(bbox: [number, number, number, number]): void {
    this.map.fitBounds(
      [
        [bbox[0], bbox[1]],
        [bbox[2], bbox[3]],
      ],
      { padding: 40, maxZoom: 17, duration: 1200 },
    );
  }

  flyToHole(holeId: string, analysis: CourseAnalysis | null): void {
    const hole = analysis?.holes.find((h) => h.hole.id === holeId);
    if (!hole) return;
    this.fitPositions(geometryPositions(hole.geometry.envelope), { maxZoom: 19 });
  }

  /** Frame a conflict together with the fairway of the hole it belongs to. */
  flyToConflict(conflict: Conflict): void {
    const hole = this.lastAnalysis?.holes.find((h) => h.hole.id === conflict.holeIds[0]);
    const positions = [
      ...geometryPositions(conflict.geometry),
      ...(hole ? geometryPositions(hole.geometry.centerline) : []),
    ];
    this.fitPositions(positions, { maxZoom: 18.5 });
  }

  /** The visible area as `[west, south, east, north]`. */
  viewBounds(): [number, number, number, number] {
    const bounds = this.map.getBounds();
    return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
  }

  resize(): void {
    this.map.resize();
  }
}
