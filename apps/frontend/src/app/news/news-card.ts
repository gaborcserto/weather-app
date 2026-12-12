import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import type { NewsArticleImage } from '@weather-news/contracts';

/** What a card shows; text and links are the publisher's, unchanged. */
export interface NewsCardArticle {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly source: string;
  readonly publishedAt: string | null;
  readonly published: string | null;
  /** Absent for text-only cards: no space is reserved for an image. */
  readonly image: NewsArticleImage | null;
}

/**
 * How a card image loads: lazily as it nears the viewport, eagerly, or eagerly at high fetch
 * priority for the likely largest contentful paint.
 */
export type NewsImageLoading = 'lazy' | 'eager' | 'priority';

/**
 * One headline as a card. The headline link is the only interactive element and its hit area
 * covers the whole card. Publisher images load directly from their host without a referrer.
 */
@Component({
  selector: 'app-news-card',
  host: { '[class.uniform]': 'uniform()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './news-card.html',
  styleUrl: './news-card.scss',
})
export class NewsCard {
  readonly article = input.required<NewsCardArticle>();
  /**
   * Cards sharing a row keep equal heights: the headline is clamped to three lines (its link
   * still carries the whole headline) and the card fills its grid cell. Otherwise the card takes
   * its natural height.
   */
  readonly uniform = input(false);
  /** Lazy by default; the News page loads its first row eagerly. */
  readonly imageLoading = input<NewsImageLoading>('lazy');
  /** Visually hidden hint appended to the link text. */
  readonly newTabHint = input.required<string>();
  /** Emits the image address when it fails to load. */
  readonly imageError = output<string>();
}
