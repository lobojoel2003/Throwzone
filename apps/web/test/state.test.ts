import { describe, expect, it } from 'vitest';
import { coerceProject, loadPrefs, loadProject, saveProject } from '../src/state/persistence';
import {
  activeFeatures,
  activeProfile,
  addHazard,
  addHole,
  allPositions,
  defaultUi,
  elevationKey,
  emptyProject,
  holePath,
  ignoreFeature,
  insertWaypoint,
  makeId,
  moveHole,
  moveWaypoint,
  removeHazard,
  removeHole,
  removeWaypoint,
  renumber,
  restoreFeature,
  reverseHole,
  updateHole,
  withElevations,
} from '../src/state/project';
import { Store } from '../src/state/store';
import type { Project } from '../src/state/types';
import { demoProject } from './fixtures';

function threeHoles(): Project {
  let project = emptyProject('Test');
  for (let i = 0; i < 3; i++) {
    project = addHole(project, [i * 0.01, 0], [i * 0.01, 0.001]).project;
  }
  return project;
}

describe('project helpers', () => {
  it('creates unique ids', () => {
    const ids = new Set(Array.from({ length: 200 }, () => makeId('x')));
    expect(ids.size).toBe(200);
  });

  it('adds, updates, moves and removes holes with numbering kept in order', () => {
    let project = threeHoles();
    expect(project.holes.map((h) => h.number)).toEqual([1, 2, 3]);
    const [a, b, c] = project.holes;
    project = moveHole(project, c!.id, -1);
    expect(project.holes.map((h) => h.id)).toEqual([a!.id, c!.id, b!.id]);
    expect(project.holes.map((h) => h.number)).toEqual([1, 2, 3]);
    expect(moveHole(project, a!.id, -1)).toBe(project);
    project = updateHole(project, a!.id, { par: 4, name: 'Opener' });
    expect(project.holes[0]).toMatchObject({ par: 4, name: 'Opener', id: a!.id });
    project = removeHole(project, a!.id);
    expect(project.holes.map((h) => h.number)).toEqual([1, 2]);
    expect(renumber(project.holes)).toEqual(project.holes);
  });

  it('reverses holes including doglegs', () => {
    let project = threeHoles();
    const id = project.holes[0]!.id;
    project = updateHole(project, id, {
      waypoints: [
        [0.0001, 0.0005],
        [0.0002, 0.0008],
      ],
    });
    const reversed = reverseHole(project, id).holes[0]!;
    expect(reversed.tee).toEqual(project.holes[0]!.basket);
    expect(reversed.waypoints).toEqual([
      [0.0002, 0.0008],
      [0.0001, 0.0005],
    ]);
    expect(holePath(reversed)).toHaveLength(4);
  });

  it('inserts waypoints into the nearest fairway segment', () => {
    let project = emptyProject();
    const { project: withHole, hole } = addHole(project, [0, 0], [0, 0.002]);
    project = updateHole(withHole, hole.id, { waypoints: [[0.001, 0.001]] });
    project = insertWaypoint(project, hole.id, [0.0011, 0.0016]);
    expect(project.holes[0]!.waypoints).toEqual([
      [0.001, 0.001],
      [0.0011, 0.0016],
    ]);
    project = insertWaypoint(project, hole.id, [0.0004, 0.0003]);
    expect(project.holes[0]!.waypoints![0]).toEqual([0.0004, 0.0003]);
    project = moveWaypoint(project, hole.id, 0, [0.0005, 0.0003]);
    expect(project.holes[0]!.waypoints![0]).toEqual([0.0005, 0.0003]);
    project = removeWaypoint(project, hole.id, 0);
    expect(project.holes[0]!.waypoints).toHaveLength(2);
    expect(insertWaypoint(project, 'missing', [0, 0])).toBe(project);
    expect(moveWaypoint(project, hole.id, 9, [0, 0])).toBe(project);
    expect(removeWaypoint(project, 'missing', 0)).toBe(project);
  });

  it('manages hazards and ignored features', () => {
    let project = demoProject();
    const total = activeFeatures(project).length;
    project = addHazard(project, {
      id: 'hz',
      category: 'path',
      geometry: { type: 'Point', coordinates: [0, 0] },
    });
    expect(activeFeatures(project)).toHaveLength(total + 1);
    project = ignoreFeature(project, 'hz');
    expect(ignoreFeature(project, 'hz')).toBe(project);
    expect(activeFeatures(project)).toHaveLength(total);
    project = restoreFeature(project, 'hz');
    project = removeHazard(project, 'hz');
    expect(activeFeatures(project)).toHaveLength(total);
    const noPaths = activeFeatures(project, { ...defaultUi().layers.categories, path: false });
    expect(noPaths.some((f) => f.category === 'path')).toBe(false);
    expect(allPositions(project).length).toBeGreaterThan(18);
  });

  it('fills in elevations from the cache', () => {
    const project = threeHoles();
    const hole = project.holes[0]!;
    const [filled] = withElevations([hole], { [elevationKey(hole.tee)]: 210 });
    expect(filled).toMatchObject({ teeElevation: 210, basketElevation: null });
    expect(elevationKey([-92.123456789, 46.8])).toBe('-92.123457,46.800000');
  });

  it('picks the active profile, including a custom one', () => {
    const project = emptyProject();
    expect(activeProfile(project).id).toBe('park');
    expect(activeProfile({ ...project, profileId: 'tournament' }).id).toBe('tournament');
    const custom = { ...activeProfile(project), id: 'custom', spreadAngleDeg: 25 };
    expect(
      activeProfile({ ...project, profileId: 'custom', customProfile: custom }).spreadAngleDeg,
    ).toBe(25);
    expect(activeProfile({ ...project, profileId: 'custom', customProfile: null }).id).toBe('park');
  });
});

describe('Store', () => {
  it('records, undoes and redoes project changes', () => {
    const store = new Store({ project: emptyProject(), ui: defaultUi() });
    const seen: string[] = [];
    const unsubscribe = store.subscribe((state) => seen.push(state.project.name));
    store.updateProject((p) => ({ ...p, name: 'A' }));
    store.updateProject((p) => ({ ...p, name: 'B' }));
    expect(store.canUndo).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.state.project.name).toBe('A');
    expect(store.canRedo).toBe(true);
    expect(store.redo()).toBe(true);
    expect(store.state.project.name).toBe('B');
    expect(store.redo()).toBe(false);
    unsubscribe();
    store.updateProject((p) => ({ ...p, name: 'C' }));
    expect(seen).toEqual(['A', 'B', 'A', 'B']);
  });

  it('groups a burst of changes after a checkpoint', () => {
    const store = new Store({ project: emptyProject('start'), ui: defaultUi() });
    store.checkpoint();
    for (const name of ['d1', 'd2', 'd3']) {
      store.updateProject((p) => ({ ...p, name }), { record: false });
    }
    store.undo();
    expect(store.state.project.name).toBe('start');
    expect(store.undo()).toBe(false);
  });

  it('ignores no-op updates and limits history', () => {
    const store = new Store({ project: emptyProject(), ui: defaultUi() }, { historyLimit: 2 });
    let calls = 0;
    store.subscribe(() => calls++);
    store.updateProject((p) => p);
    expect(calls).toBe(0);
    for (const name of ['1', '2', '3']) store.updateProject((p) => ({ ...p, name }));
    store.undo();
    store.undo();
    expect(store.undo()).toBe(false);
    expect(store.state.project.name).toBe('1');
  });

  it('updates UI state without touching history', () => {
    const store = new Store({ project: emptyProject(), ui: defaultUi() });
    store.updateUi({ mode: 'add-hole' });
    store.updateUi((ui) => ({ units: ui.units === 'metric' ? 'imperial' : 'metric' }));
    expect(store.state.ui.mode).toBe('add-hole');
    expect(store.canUndo).toBe(false);
    store.replaceProject(emptyProject('Other'));
    expect(store.canUndo).toBe(true);
  });
});

describe('persistence', () => {
  it('coerces stored projects and rejects foreign data', () => {
    expect(coerceProject(null)).toBeNull();
    expect(coerceProject({ schema: 'other', holes: [] })).toBeNull();
    const project = coerceProject({ schema: 'throwzone/project@1', holes: [], name: 5 });
    expect(project).toMatchObject({ name: 'Untitled course', hazards: [], ignoredFeatureIds: [] });
    expect(project!.osm.features).toEqual([]);
  });

  it('degrades gracefully without localStorage', () => {
    expect(loadProject()).toBeNull();
    expect(saveProject(emptyProject())).toBe(true);
    expect(loadPrefs()).toEqual({});
  });

  it('uses localStorage when present', () => {
    const data = new Map<string, string>();
    const fake = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    Object.assign(globalThis, { localStorage: fake });
    try {
      expect(saveProject(emptyProject('Saved'))).toBe(true);
      expect(loadProject()?.name).toBe('Saved');
      data.set('throwzone:project', '{broken');
      expect(loadProject()).toBeNull();
      Object.assign(fake, {
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      });
      expect(saveProject(emptyProject())).toBe(false);
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});

describe('preferences', () => {
  it('saves and loads preferences through localStorage', async () => {
    const { savePrefs } = await import('../src/state/persistence');
    const data = new Map<string, string>();
    Object.assign(globalThis, {
      localStorage: {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
      },
    });
    try {
      savePrefs({ units: 'imperial', basemap: 'plan' });
      expect(loadPrefs()).toEqual({ units: 'imperial', basemap: 'plan' });
      data.set('throwzone:prefs', 'not json');
      expect(loadPrefs()).toEqual({});
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});
