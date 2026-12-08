import { NEWS_ARTICLES_LIMIT, type NewsArticle } from '@weather-news/contracts';

/** Sort before deduplication so the same article always has the same winner. */
export function aggregateArticles(feeds: readonly (readonly NewsArticle[])[]): NewsArticle[] {
  const articles = feeds.flat().sort(compareArticles);
  const urls = new Set<string>();
  const sourceIds = new Set<string>();
  const result: NewsArticle[] = [];

  for (const article of articles) {
    const sourceKey = JSON.stringify([article.sourceId, article.id]);
    if (urls.has(article.url) || sourceIds.has(sourceKey)) {
      continue;
    }
    urls.add(article.url);
    sourceIds.add(sourceKey);
    result.push(article);
    if (result.length === NEWS_ARTICLES_LIMIT) {
      break;
    }
  }

  return result;
}

function compareArticles(a: NewsArticle, b: NewsArticle): number {
  if (a.publishedAt !== b.publishedAt) {
    if (a.publishedAt === null) {
      return 1;
    }
    if (b.publishedAt === null) {
      return -1;
    }

    return a.publishedAt > b.publishedAt ? -1 : 1;
  }

  return (
    compareText(a.sourceId, b.sourceId) ||
    compareText(a.id, b.id) ||
    compareText(a.url, b.url) ||
    compareText(a.title, b.title)
  );
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
