export function openApiEnabled(environment: NodeJS.ProcessEnv = process.env): boolean {
  const configured = environment.OPENAPI_ENABLED;

  if (configured === undefined) {
    return environment.NODE_ENV !== 'production';
  }

  if (configured === 'true') {
    return true;
  }

  if (configured === 'false') {
    return false;
  }

  throw new Error('OPENAPI_ENABLED must be true or false');
}
