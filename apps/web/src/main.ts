import './styles.css';
import { BUILD, buildLabel } from './report/build-info';
import { loadPrefs, loadProject } from './state/persistence';
import { defaultUi, emptyProject } from './state/project';
import { Store } from './state/store';
import { App } from './ui/app';
import { html, patch, raw } from './ui/dom';
import { renderLegend } from './ui/views';

function boot(): void {
  const prefs = loadPrefs();
  const ui = defaultUi();
  const store = new Store({
    project: loadProject() ?? emptyProject(),
    ui: {
      ...ui,
      ...(prefs.units ? { units: prefs.units } : {}),
      ...(prefs.basemap ? { basemap: prefs.basemap } : {}),
      layers: {
        ...ui.layers,
        ...prefs.layers,
        categories: { ...ui.layers.categories, ...prefs.layers?.categories },
      },
    },
  });

  patch(document.getElementById('legend'), renderLegend());
  patch(
    document.getElementById('sidebar-footer'),
    html`<span title="${BUILD.fullCommit}" data-testid="build-label">${buildLabel()}</span>
      <a href="https://github.com/lobojoel2003/Throwzone" target="_blank" rel="noopener"
        >${raw('GitHub')}</a
      >`,
  );
  document.documentElement.dataset.version = BUILD.version;

  const app = new App(store);
  app.start();
  // Exposed for debugging and end-to-end tests.
  Object.assign(window, { throwzone: { store, app, build: BUILD } });
}

boot();
