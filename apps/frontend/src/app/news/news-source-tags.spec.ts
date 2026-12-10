import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import type { NewsSource, NewsSourceCatalog } from '@weather-news/contracts';

import { LanguageService } from '../language.service';
import { NewsApi } from './news-api';
import { NewsSourceTags } from './news-source-tags';
import { NewsSources } from './news-sources';

function source(id: string, name: string, region: NewsSource['region']): NewsSource {
  return { id, name, language: 'hu', category: null, region };
}

const catalog: readonly NewsSource[] = [
  source('cnn', 'CNN', 'global'),
  source('444', '444', 'domestic'),
  source('hvg', 'HVG', 'domestic'),
  source('telex', 'Telex', 'domestic'),
  source('euronews', 'Euronews', 'european'),
];

async function render(
  sources: () => Observable<NewsSourceCatalog> = () => of({ sources: [...catalog] }),
) {
  TestBed.configureTestingModule({ providers: [{ provide: NewsApi, useValue: { sources } }] });
  TestBed.inject(LanguageService).setLanguage('en');
  const fixture = TestBed.createComponent(NewsSourceTags);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const tags = () => [...element.querySelectorAll<HTMLButtonElement>('li button')];

  return { fixture, element, tags, state: TestBed.inject(NewsSources) };
}

describe('NewsSourceTags', () => {
  it('lists every source as a toggle in region and catalog order under a heading', async () => {
    const { element, tags } = await render();

    expect(element.querySelector('h2')?.textContent).toBe('News sources');
    expect(tags().map((tag) => tag.textContent?.trim())).toEqual([
      '444',
      'HVG',
      'Telex',
      'Euronews',
      'CNN',
    ]);
    expect(tags().every((tag) => tag.type === 'button')).toBe(true);
    expect(tags().map((tag) => tag.getAttribute('aria-pressed'))).toEqual(Array(5).fill('false'));
  });

  it('selects several sources in click order while the tags keep their places', async () => {
    const { fixture, tags, state } = await render();
    const order = () => tags().map((tag) => tag.textContent?.trim());
    const before = order();

    for (const name of ['Telex', 'CNN', '444']) {
      tags()
        .find((tag) => tag.textContent?.trim() === name)
        ?.click();
    }

    await fixture.whenStable();

    expect(state.enabledIds()).toEqual(['telex', 'cnn', '444']);
    expect(order()).toEqual(before);
    expect(tags().map((tag) => tag.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'true',
      'false',
      'true',
    ]);

    tags()[2]?.click();
    await fixture.whenStable();

    expect(state.enabledIds()).toEqual(['cnn', '444']);
    expect(tags()[2]?.getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps unselected tags focusable but refuses them at the selection limit', async () => {
    const { fixture, element, tags, state } = await render();
    state.setCatalog(
      Array.from({ length: state.limit + 1 }, (_, index) =>
        source(`s${index}`, `S${index}`, 'domestic'),
      ),
    );

    for (let index = 0; index < state.limit; index++) {
      state.setEnabled(`s${index}`, true);
    }

    await fixture.whenStable();
    const last = tags().at(-1);
    last?.click();
    await fixture.whenStable();

    expect(last?.getAttribute('aria-disabled')).toBe('true');
    expect(last?.disabled).toBe(false);
    expect(state.enabledIds()).toHaveLength(state.limit);
    expect(element.querySelector('.hint.limit')).not.toBeNull();
  });

  it('offers a retry when the catalog cannot load', async () => {
    const { element } = await render(() => throwError(() => new Error('offline')));

    expect(element.querySelector('li')).toBeNull();
    expect(element.querySelector('.retry')?.textContent?.trim()).toBe('Try again');
  });
});
