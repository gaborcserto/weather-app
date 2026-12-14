export function mediaQuery(document: Document, query: string): MediaQueryList | null {
  const view = document.defaultView;

  return view && typeof view.matchMedia === 'function' ? view.matchMedia(query) : null;
}
