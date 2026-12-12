import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/** Row track of a masonry grid; spans round up to it, so vertical gaps exceed the gap by less. */
export const MASONRY_ROW_PX = 4;

/** Rows an item of the given height spans, including the gap below it. */
export function masonrySpan(height: number, gap: number, row = MASONRY_ROW_PX): number {
  return Math.max(1, Math.ceil((height + gap) / row));
}

/**
 * Packs natural-height grid items into columns without stretching them. Each item spans as many
 * small row tracks as its height needs; grid auto-placement (never dense) then puts it in the
 * first column with room, in DOM order, so reading and keyboard order stay the document order and
 * items cannot overlap. Spans follow item size changes, such as a failed image leaving a text-only
 * card. With one column, or without ResizeObserver, the plain grid stays in place: items keep
 * their natural height and only the row they share decides spacing.
 *
 * Spans are written in the next animation frame, at most once per frame, never inside the
 * observer callback: a new span can move an item to a column whose fractional width differs by a
 * subpixel, and a size change caused during the callback would be left undelivered ("ResizeObserver
 * loop completed with undelivered notifications"). The resulting notification arrives in the next
 * frame, finds the spans unchanged and writes nothing.
 */
@Directive({ selector: '[appMasonryGrid]' })
export class MasonryGrid {
  private readonly grid = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const view = this.grid.ownerDocument.defaultView;

      if (!view?.ResizeObserver || !view.MutationObserver) {
        return;
      }

      let frame: number | null = null;
      const scheduleLayout = () => {
        frame ??= view.requestAnimationFrame(() => {
          frame = null;
          this.layout(view);
        });
      };
      // Items, not the grid, are observed: spans change the grid's height, never an item's.
      const sizes = new view.ResizeObserver(scheduleLayout);
      const observeItems = () => {
        sizes.disconnect();
        [...this.grid.children].forEach((item) => sizes.observe(item));
      };
      const items = new view.MutationObserver(observeItems);

      observeItems();
      items.observe(this.grid, { childList: true });
      destroyRef.onDestroy(() => {
        sizes.disconnect();
        items.disconnect();

        if (frame !== null) {
          view.cancelAnimationFrame(frame);
        }
      });
    });
  }

  private layout(view: Window): void {
    const style = view.getComputedStyle(this.grid);
    const columns = style.gridTemplateColumns.split(' ').filter(Boolean).length;
    const items = [...this.grid.children].filter(
      (item): item is HTMLElement => item instanceof HTMLElement,
    );
    const packed = columns > 1;

    this.grid.classList.toggle('masonry', packed);

    for (const item of items) {
      if (packed) {
        const span = masonrySpan(item.getBoundingClientRect().height, parseFloat(style.columnGap));

        item.style.gridRowEnd = `span ${span}`;
      } else {
        item.style.removeProperty('grid-row-end');
      }
    }
  }
}
