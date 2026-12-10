/** The document's media query list, or null where the environment has no `matchMedia`. */
export function mediaQuery(document: Document, query: string): MediaQueryList | null {
  const view = document.defaultView;

  return view && typeof view.matchMedia === 'function' ? view.matchMedia(query) : null;
}
