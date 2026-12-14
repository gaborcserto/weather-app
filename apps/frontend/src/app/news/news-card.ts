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

// `priority` loads eagerly at high fetch priority, for the likely largest contentful paint.
export type NewsImageLoading = 'lazy' | 'eager' | 'priority';

// Publisher images load directly from their host without a referrer.
@Component({
  selector: 'app-news-card',
  host: { '[class.uniform]': 'uniform()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './news-card.html',
  styleUrl: './news-card.scss',
})
export class NewsCard {
  readonly article = input.required<NewsCardArticle>();
  // Clamps headlines to three lines so cards sharing a row keep equal heights; the link still
  // carries the whole headline.
  readonly uniform = input(false);
  readonly imageLoading = input<NewsImageLoading>('lazy');
  readonly newTabHint = input.required<string>();
  readonly imageError = output<string>();
}
