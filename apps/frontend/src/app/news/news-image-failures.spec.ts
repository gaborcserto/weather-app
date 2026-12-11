import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { NewsImageFailures } from './news-image-failures';

describe('NewsImageFailures', () => {
  it('records each failed address once and forgets the oldest beyond its bound', () => {
    const failures = TestBed.inject(NewsImageFailures);
    const first = failures.urls();

    failures.add('https://img.example.com/0.jpg');
    const recorded = failures.urls();
    failures.add('https://img.example.com/0.jpg');

    expect(first.size).toBe(0);
    expect(failures.urls()).toBe(recorded);

    for (let index = 1; index <= 200; index++) {
      failures.add(`https://img.example.com/${index}.jpg`);
    }

    expect(failures.urls().size).toBe(200);
    expect(failures.urls().has('https://img.example.com/0.jpg')).toBe(false);
    expect(failures.urls().has('https://img.example.com/200.jpg')).toBe(true);
  });
});
