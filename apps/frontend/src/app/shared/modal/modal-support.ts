const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

/** Rendered controls that Tab reaches; only the checked radio of a group is a tab stop. */
export function tabStops(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (control) =>
      control.getClientRects().length > 0 &&
      !(control instanceof HTMLInputElement && control.type === 'radio' && !control.checked),
  );
}

/**
 * Keeps Tab and Shift+Tab cycling inside a modal. A modal dialog makes the page inert, but Tab can
 * still leave it for the browser's own interface.
 */
export function containTabFocus(container: HTMLElement, event: KeyboardEvent): void {
  if (event.key !== 'Tab') {
    return;
  }

  const controls = tabStops(container);
  const first = controls[0];
  const last = controls.at(-1);
  const active = container.ownerDocument.activeElement;

  if (event.shiftKey && active === first && last) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last && first) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Locks page scrolling behind a modal and returns the function that restores it. The scrollbar's
 * width is kept as body padding, so the page does not shift sideways.
 */
export function lockPageScroll(document: Document): () => void {
  const root = document.documentElement;
  const body = document.body;
  const view = document.defaultView;
  const gap = (view?.innerWidth ?? 0) - root.clientWidth;
  const previousOverflow = root.style.overflow;
  const previousPadding = body.style.paddingRight;

  if (gap > 0) {
    const padding = Number.parseFloat(view?.getComputedStyle(body).paddingRight ?? '0') || 0;

    body.style.paddingRight = `${padding + gap}px`;
  }

  root.style.overflow = 'hidden';

  return () => {
    root.style.overflow = previousOverflow;
    body.style.paddingRight = previousPadding;
  };
}

/** True when the user asks for reduced motion, so exit transitions are skipped. */
export function prefersReducedMotion(document: Document): boolean {
  return document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
