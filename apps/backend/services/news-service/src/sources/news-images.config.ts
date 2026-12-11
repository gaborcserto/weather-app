/** Injection token for whether RSS image metadata is extracted and delivered, read at startup. */
export const NEWS_IMAGES_ENABLED = Symbol('NEWS_IMAGES_ENABLED');

/**
 * Reads `NEWS_IMAGES_ENABLED`. Only the exact strings `true` and `false` are accepted, whatever
 * `NODE_ENV` is; when unset, images are disabled. The flag is an operator choice, not a record of
 * publisher permission.
 */
export function newsImagesEnabled(environment: NodeJS.ProcessEnv = process.env): boolean {
  const configured = environment.NEWS_IMAGES_ENABLED;

  if (configured === undefined) {
    return false;
  }

  if (configured === 'true') {
    return true;
  }

  if (configured === 'false') {
    return false;
  }

  throw new Error('NEWS_IMAGES_ENABLED must be true or false');
}
