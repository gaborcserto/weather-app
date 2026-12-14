export const NEWS_IMAGES_ENABLED = Symbol('NEWS_IMAGES_ENABLED');

// Only the exact strings `true` and `false` are accepted; unset disables images. The flag is an
// operator choice, not publisher permission.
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
