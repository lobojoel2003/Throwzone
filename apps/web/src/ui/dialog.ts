import { html, type SafeHtml } from './dom';

export interface DialogAction<T extends string> {
  label: string;
  value: T;
  variant?: 'primary' | 'danger';
}

export interface DialogOptions<T extends string> {
  title: string;
  body: SafeHtml;
  actions: DialogAction<T>[];
  /** Read form fields inside the dialog when it closes. */
  wide?: boolean;
}

export interface DialogResult<T extends string> {
  value: T | null;
  form: FormData | null;
}

/** A modal dialog built on `<dialog>`. Resolves with the chosen action, or `null`. */
export function showDialog<T extends string>(options: DialogOptions<T>): Promise<DialogResult<T>> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = `dialog ${options.wide ? 'dialog-wide' : ''}`;
    dialog.innerHTML = html`<form method="dialog">
      <h2>${options.title}</h2>
      <div class="dialog-body">${options.body}</div>
      <menu>
        ${options.actions.map(
          (a) =>
            html`<button
              type="submit"
              value="${a.value}"
              class="btn ${a.variant ? `btn-${a.variant}` : ''}"
            >
              ${a.label}
            </button>`,
        )}
      </menu>
    </form>`.toString();
    document.body.append(dialog);
    const form = dialog.querySelector('form')!;
    let chosen: T | null = null;
    form.addEventListener('submit', (event) => {
      chosen = ((event as SubmitEvent).submitter as HTMLButtonElement | null)?.value as T | null;
    });
    dialog.addEventListener('close', () => {
      const data = chosen ? new FormData(form) : null;
      dialog.remove();
      resolve({ value: chosen, form: data });
    });
    dialog.showModal();
    dialog.querySelector<HTMLElement>('.btn-primary, .btn-danger')?.focus();
  });
}

export async function confirmDialog(
  title: string,
  body: SafeHtml,
  confirmLabel: string,
  variant: 'primary' | 'danger' = 'primary',
): Promise<boolean> {
  const result = await showDialog({
    title,
    body,
    actions: [
      { label: 'Cancel', value: 'cancel' },
      { label: confirmLabel, value: 'ok', variant },
    ],
  });
  return result.value === 'ok';
}
