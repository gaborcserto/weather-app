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

function render(columns: string) {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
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
  FakeResizeObserver.callback?.();

  const list = (fixture.nativeElement as HTMLElement).querySelector('ul');

  if (!list) {
    throw new Error('Missing list');
  }

  return list;
}

describe('MasonryGrid', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    FakeResizeObserver.callback = null;
  });

  it('spans each item by its natural height in document order when there are columns', () => {
    const list = render('300px 300px 300px');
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
    const list = render('300px');

    expect(list.classList).not.toContain('masonry');
    expect([...list.querySelectorAll('li')].every((item) => !item.style.gridRowEnd)).toBe(true);
  });
});
