import stylistic from '@stylistic/eslint-plugin';
import angular from 'angular-eslint';

import javascript from '@weather-news/eslint-config/javascript';
import typescript from '@weather-news/eslint-config/typescript';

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
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx,mts,cts}'],
    plugins: { '@stylistic': stylistic },
    rules: {
      '@stylistic/padding-line-between-statements': [
        'error',
        { blankLine: 'always', prev: '*', next: 'return' },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    languageOptions: { parserOptions: { projectService: true } },
    rules: { '@typescript-eslint/no-deprecated': 'error' },
  },
  ...angular.configs.tsRecommended.map((config) => ({
    ...config,
    files: ['apps/frontend/**/*.ts'],
  })),
  { files: ['apps/frontend/**/*.ts'], processor: angular.createProcessor() },
  ...angular.configs.templateRecommended.map((config) => ({ ...config, files: ['**/*.html'] })),
];
