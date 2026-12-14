import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { LanguageService } from '../language.service';

export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

@Component({
  selector: 'app-place-attribution',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p>
    {{ locale.text().placeAttributionBefore }}
    <a [href]="copyrightUrl" target="_blank" rel="noopener noreferrer"
      >OpenStreetMap<span class="visually-hidden"> {{ locale.text().opensInNewTab }}</span></a
    >
    {{ locale.text().placeAttributionAfter }}
  </p>`,
  styles: `
    p {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: var(--text-xs);
      line-height: var(--leading-snug);
    }
    a {
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 0.15em;
    }
    a:hover {
      color: var(--color-accent-hover);
    }
  `,
})
export class PlaceAttribution {
  readonly locale = inject(LanguageService);
  readonly copyrightUrl = OSM_COPYRIGHT_URL;
}
