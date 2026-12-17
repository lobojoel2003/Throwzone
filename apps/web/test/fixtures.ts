import { analyzeCourse } from '@throwzone/geometry';
import demo from '../src/data/demo-course.json';
import { coerceProject } from '../src/state/persistence';
import { activeFeatures, activeProfile, defaultUi } from '../src/state/project';
import type { AppState, Project } from '../src/state/types';

export function demoProject(): Project {
  const project = coerceProject(structuredClone(demo));
  if (!project) throw new Error('demo fixture is invalid');
  return project;
}

export function demoAnalysis(project = demoProject()) {
  return analyzeCourse(
    { holes: project.holes, features: activeFeatures(project) },
    { profile: activeProfile(project) },
  );
}

export function demoState(): AppState {
  return { project: demoProject(), ui: { ...defaultUi(), units: 'imperial' } };
}
