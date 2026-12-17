import { download, html, raw } from './dom';
import { ICONS } from './icons';

export type DocumentKind = 'report' | 'signs';

const PAGE_RULES: Record<DocumentKind, string> = {
  report: '@page { size: letter portrait; margin: 0.45in; }',
  signs: '@page { size: 12in 18in; margin: 0; }',
};

/** Full-screen preview for printable documents (the safety report and tee signs). */
export class DocumentView {
  private readonly root: HTMLElement;

  constructor() {
    this.root = document.getElementById('document-view')!;
    this.root.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-doc]');
      if (!target) return;
      const action = target.dataset.doc;
      if (action === 'close') this.close();
      if (action === 'print') window.print();
      if (action === 'download-svg') {
        const svg = target.closest('figure')?.querySelector('svg');
        if (svg) download(target.dataset.file ?? 'sign.svg', svg.outerHTML, 'image/svg+xml');
      }
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(kind: DocumentKind, title: string, content: string): void {
    let style = document.getElementById('print-page-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'print-page-style';
      document.head.append(style);
    }
    style.textContent = PAGE_RULES[kind];
    document.body.dataset.document = kind;
    this.root.innerHTML = html`<div class="doc-toolbar">
        <strong>${title}</strong>
        <span class="spacer"></span>
        <button type="button" class="btn btn-primary" data-doc="print">
          ${raw(ICONS.print)}Print or save as PDF
        </button>
        <button type="button" class="icon-btn" data-doc="close" title="Close (Esc)">
          ${raw(ICONS.close)}
        </button>
      </div>
      <div class="doc-pages doc-${kind}">${raw(content)}</div>`.toString();
    this.root.hidden = false;
    this.root.scrollTop = 0;
    this.root.querySelector<HTMLElement>('[data-doc="print"]')?.focus();
  }

  close(): void {
    this.root.hidden = true;
    this.root.innerHTML = '';
    delete document.body.dataset.document;
  }
}
