import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MASONRY_ROW_PX, MasonryGrid, masonrySpan } from './masonry-grid';

describe('masonrySpan', () => {
  it('covers the height and the gap below it in whole row tracks', () => {
    expect(masonrySpan(300, 16)).toBe(79);
    expect(masonrySpan(300, 16) * MASONRY_ROW_PX).toBeGreaterThanOrEqual(316);
    expect(masonrySpan(301, 16, 1)).toBe(317);
    expect(masonrySpan(0, 0)).toBe(1);
  });
});

@Component({
  imports: [MasonryGrid],
  template: `<ul appMasonryGrid>
    @for (height of heights; track $index) {
      <li [attr.data-height]="height">{{ height }}</li>
    }
  </ul>`,
})
class Host {
  heights = [320, 120, 200];
}

/** Captures the observer callback so a test can deliver size changes itself. */
class FakeResizeObserver {
  static callback: (() => void) | null = null;
  readonly observed: Element[] = [];

  constructor(callback: () => void) {
    FakeResizeObserver.callback = callback;
  }

  observe(element: Element): void {
    this.observed.push(element);
  }

  disconnect(): void {
    this.observed.length = 0;
  }
}

/** Animation frames that run only when a test flushes them. */
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 1;

function flushFrames(): void {
  const pending = [...frames.values()];

  frames.clear();
  pending.forEach((callback) => callback(0));
}

function render(columns: string) {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(nextFrame, callback);

    return nextFrame++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    gridTemplateColumns: columns,
    columnGap: '16px',
  } as CSSStyleDeclaration);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return { height: Number(this.dataset['height'] ?? 0) } as DOMRect;
  });

  const fixture = TestBed.createComponent(Host);

  fixture.detectChanges();
  TestBed.tick();

  const list = (fixture.nativeElement as HTMLElement).querySelector('ul');

  if (!list) {
    throw new Error('Missing list');
  }

  return { fixture, list };
}

/** Delivers a size notification and runs the frame it schedules. */
function deliverSizes(): void {
  FakeResizeObserver.callback?.();
  flushFrames();
}

describe('MasonryGrid', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    FakeResizeObserver.callback = null;
    frames.clear();
  });

  it('spans each item by its natural height in document order when there are columns', () => {
    const { list } = render('300px 300px 300px');
    deliverSizes();

    const items = [...list.querySelectorAll('li')];

    expect(list.classList).toContain('masonry');
    expect(items.map((item) => item.style.gridRowEnd)).toEqual([
      `span ${masonrySpan(320, 16)}`,
      `span ${masonrySpan(120, 16)}`,
      `span ${masonrySpan(200, 16)}`,
    ]);
    expect(items.map((item) => item.textContent)).toEqual(['320', '120', '200']);
  });

  it('keeps the plain flow in a single column', () => {
    const { list } = render('300px');

    deliverSizes();

    expect(list.classList).not.toContain('masonry');
    expect([...list.querySelectorAll('li')].every((item) => !item.style.gridRowEnd)).toBe(true);
  });

  it('writes spans in one later frame, never inside the observer callback', () => {
    const { list } = render('300px 300px 300px');
    const items = [...list.querySelectorAll('li')];

    FakeResizeObserver.callback?.();
    FakeResizeObserver.callback?.();
    expect(list.classList).not.toContain('masonry');
    expect(items.every((item) => !item.style.gridRowEnd)).toBe(true);
    expect(frames.size).toBe(1);

    flushFrames();
    expect(items[0]?.style.gridRowEnd).toBe(`span ${masonrySpan(320, 16)}`);
  });

  it('cancels a pending layout frame when destroyed', () => {
    const { fixture, list } = render('300px 300px 300px');

    FakeResizeObserver.callback?.();
    fixture.destroy();
    expect(frames.size).toBe(0);
    expect(list.classList).not.toContain('masonry');
  });
});
