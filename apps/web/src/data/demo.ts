import type { Project } from '../state/types';
import { coerceProject } from '../state/persistence';

/** The bundled demo: a hypothetical layout with real OpenStreetMap features around it. */
export async function loadDemoProject(): Promise<Project> {
  const module = await import('./demo-course.json');
  const project = coerceProject(module.default);
  if (!project) throw new Error('The demo course could not be read.');
  return structuredClone(project);
}
