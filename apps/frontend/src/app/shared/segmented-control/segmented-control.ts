import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';

export interface SegmentOption<T extends string | number> {
  value: T;
  /** Visible text, or the accessible name and tooltip when an icon is shown instead. */
  label: string;
  /** Registered ng-icons name; the consumer provides the icon. */
  icon?: string;
  /** Shown but not selectable, for example while its data is unavailable. */
  disabled?: boolean;
}

/**
 * Native radio group with a sliding indicator. Only the selected segment has a surface; the others
 * are transparent text or icons. The default variant uses equal segments; the
 * scrollable variant sizes segments to their labels, scrolls horizontally and measures the
 * indicator from the selected segment.
 */
@Component({
  selector: 'app-segmented-control',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './segmented-control.html',
  styleUrl: './segmented-control.scss',
  host: { '(document:keydown.escape)': 'tooltipsDismissed.set(true)' },
})
export class SegmentedControl<T extends string | number> {
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly options = input.required<readonly SegmentOption<T>[]>();
  readonly value = input.required<T>();
  readonly scrollable = input(false);
  readonly valueChange = output<T>();
  readonly selectedIndex = computed(() =>
    this.options().findIndex((option) => option.value === this.value()),
  );
  /**
   * Escape anywhere hides an open tooltip without moving the pointer or focus (WCAG 1.4.13); it
   * shows again when focus moves into the control or the pointer re-enters it.
   */
  protected readonly tooltipsDismissed = signal(false);

  private readonly document = inject(DOCUMENT);
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');
  private placed = false;

  constructor() {
    afterRenderEffect(() => {
      // Read the signals so selection, option and label changes reposition the indicator.
      this.selectedIndex();
      this.options();

      if (this.scrollable()) {
        this.placeIndicator(true);
      }
    });

    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      if (!this.scrollable()) {
        return;
      }

      // Native listeners keep scrolling and resizing outside Angular change detection.
      const track = this.track().nativeElement;
      const updateEdges = () => this.updateEdges(track);
      const observer =
        typeof ResizeObserver === 'undefined'
          ? undefined
          : new ResizeObserver(() => {
              // A new track width, such as the filter wrapping under its heading, keeps the
              // selected segment in view.
              this.placeIndicator(true);
              updateEdges();
            });

      track.addEventListener('scroll', updateEdges, { passive: true });
      observer?.observe(track);
      updateEdges();
      destroyRef.onDestroy(() => {
        track.removeEventListener('scroll', updateEdges);
        observer?.disconnect();
      });
    });
  }

  /** Marks clipped ends so CSS can fade them, signalling more options without a scrollbar. */
  private updateEdges(track: HTMLElement): void {
    const end = track.scrollWidth - track.clientWidth - track.scrollLeft;

    track.classList.toggle('clipped-start', track.scrollLeft > 1);
    track.classList.toggle('clipped-end', end > 1);
  }

  private placeIndicator(reveal: boolean): void {
    const track = this.track().nativeElement;
    const selected = track.querySelectorAll<HTMLElement>('label')[this.selectedIndex()];

    if (!selected) {
      return;
    }

    // Offsets are relative to the scrolling track, so the indicator scrolls with its segment.
    track.style.setProperty('--indicator-x', `${selected.offsetLeft}px`);
    track.style.setProperty('--indicator-width', `${selected.offsetWidth}px`);

    if (reveal) {
      this.reveal(track, selected);
    }

    // The first placement must not animate from the start of the track.
    track.classList.toggle('placed', this.placed);
    this.placed = true;
  }

  private reveal(track: HTMLElement, selected: HTMLElement): void {
    const start = selected.offsetLeft;
    const end = start + selected.offsetWidth;
    const padding = 24;
    let left: number | undefined;

    if (start - padding < track.scrollLeft) {
      left = Math.max(0, start - padding);
    } else if (end + padding > track.scrollLeft + track.clientWidth) {
      left = end + padding - track.clientWidth;
    }

    if (left !== undefined) {
      const reduced = this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');

      track.scrollTo({ left, behavior: reduced?.matches || !this.placed ? 'auto' : 'smooth' });
    }
  }
}
