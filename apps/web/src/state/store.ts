import type { AppState, Project, UiState } from './types';

type Listener = (state: AppState, previous: AppState) => void;

export interface StoreOptions {
  historyLimit?: number;
}

/**
 * A tiny state container. The project is immutable and undoable; the UI state is not.
 * Call `checkpoint()` before a burst of changes (such as a drag) and pass
 * `{ record: false }` to the updates in the burst, so the whole burst undoes in one step.
 */
export class Store {
  private current: AppState;
  private readonly listeners = new Set<Listener>();
  private readonly past: Project[] = [];
  private future: Project[] = [];
  private readonly limit: number;

  constructor(initial: AppState, options: StoreOptions = {}) {
    this.current = initial;
    this.limit = options.historyLimit ?? 100;
  }

  get state(): AppState {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Save the current project to the undo history. */
  checkpoint(): void {
    this.past.push(this.current.project);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  updateProject(update: (project: Project) => Project, options: { record?: boolean } = {}): void {
    const next = update(this.current.project);
    if (next === this.current.project) return;
    if (options.record ?? true) this.checkpoint();
    this.set({ ...this.current, project: next });
  }

  /** Replace the project, for example after opening a file. Undoable. */
  replaceProject(project: Project): void {
    this.checkpoint();
    this.set({ ...this.current, project });
  }

  updateUi(patch: Partial<UiState> | ((ui: UiState) => Partial<UiState>)): void {
    const changes = typeof patch === 'function' ? patch(this.current.ui) : patch;
    this.set({ ...this.current, ui: { ...this.current.ui, ...changes } });
  }

  undo(): boolean {
    const previous = this.past.pop();
    if (!previous) return false;
    this.future.push(this.current.project);
    this.set({ ...this.current, project: previous });
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.current.project);
    this.set({ ...this.current, project: next });
    return true;
  }

  private set(next: AppState): void {
    const previous = this.current;
    this.current = next;
    for (const listener of this.listeners) listener(next, previous);
  }
}
