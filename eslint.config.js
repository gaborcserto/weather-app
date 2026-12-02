import javascript from '@weather-news/eslint-config/javascript';
import typescript from '@weather-news/eslint-config/typescript';
import angular from 'angular-eslint';

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.turbo/**',
      '**/.angular/**',
      '**/.notes/**',
      '**/.references/**',
      '**/.agents/**',
      '**/playwright-report/**',
      '**/test-results/**',
    ],
  },
  ...javascript.map((config) => ({ ...config, files: ['**/*.{js,mjs,cjs}'] })),
  ...typescript.map((config) => ({ ...config, files: ['**/*.{ts,tsx,mts,cts}'] })),
  ...angular.configs.tsRecommended.map((config) => ({
    ...config,
    files: ['apps/frontend/**/*.ts'],
  })),
  { files: ['apps/frontend/**/*.ts'], processor: angular.createProcessor() },
  ...angular.configs.templateRecommended.map((config) => ({ ...config, files: ['**/*.html'] })),
];
