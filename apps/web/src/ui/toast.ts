export type ToastKind = 'info' | 'success' | 'error';

/** Show a short notice in the corner. */
export function toast(message: string, kind: ToastKind = 'info', timeout = 3800): void {
  const root = document.getElementById('toasts');
  if (!root) return;
  const element = document.createElement('div');
  element.className = `toast toast-${kind}`;
  element.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  element.textContent = message;
  root.append(element);
  requestAnimationFrame(() => element.classList.add('is-visible'));
  setTimeout(() => {
    element.classList.remove('is-visible');
    setTimeout(() => element.remove(), 300);
  }, timeout);
}
