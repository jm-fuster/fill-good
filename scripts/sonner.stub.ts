/** En lugar de `sonner`, para comprobar los avisos sin pantalla (`check-list-sync.mjs`). */
type Toast = {
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
};

/** Los que se habrían enseñado, en orden. */
export const toasts: Toast[] = [];

const show = (title: string, options: Omit<Toast, "title"> = {}) => {
  toasts.push({ title, ...options });
};

export const toast = Object.assign(show, {
  success: show,
  info: show,
  warning: show,
  error: show,
});
