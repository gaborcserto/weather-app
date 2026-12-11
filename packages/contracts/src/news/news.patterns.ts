export const newsPatterns = {
  sources: 'news.sources.list',
  articles: 'news.articles.get',
} as const;

export const NEWS_SOURCE_SELECTION_LIMIT = 10;
export const NEWS_ARTICLES_PER_SOURCE_LIMIT = 20;
export const NEWS_ARTICLES_LIMIT = 100;
export const NEWS_SOURCE_ID_MAX_LENGTH = 64;
export const NEWS_ARTICLE_ID_MAX_LENGTH = 256;
export const NEWS_HEADLINE_MAX_LENGTH = 300;
export const NEWS_ARTICLE_URL_MAX_LENGTH = 2048;
export const NEWS_IMAGE_URL_MAX_LENGTH = 2048;
/** Largest accepted image dimension in pixels; larger publisher values are treated as absent. */
export const NEWS_IMAGE_DIMENSION_MAX = 10_000;
