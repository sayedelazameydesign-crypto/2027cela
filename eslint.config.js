const js = require('@eslint/js');
const tseslint = require('typescript-eslint');
const globals = require('globals');

// Lightweight flat config: TypeScript recommended rules, with the type-aware
// `no-floating-promises` rule backed by `parserOptions.projectService` (each source
// file resolves to its nearest tsconfig.json). Critical rules are `error` gates
// enforced by CI (`pnpm lint`); `no-explicit-any` stays `warn` for now.
module.exports = tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'coverage/**',
      '**/*.config.js',
      '**/*.config.mjs',
      '**/*.config.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Type-aware rules for TypeScript sources that belong to a tsconfig project.
    files: ['**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    files: [
      'packages/**/src/**/*.ts',
      'tools/**/src/**/*.ts',
      'apps/cli/src/**/*.ts',
      'workflows/**/*.ts',
      'tests/**/*.ts',
    ],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    files: ['apps/web/src/**/*.ts'],
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
  {
    // Cloudflare Worker code: web-standard fetch APIs, no Node runtime.
    files: ['workers/**/src/**/*.ts'],
    languageOptions: {
      globals: { ...globals.serviceworker },
    },
  },
  {
    // Standalone Node scripts (plain Node, no tsconfig project).
    files: ['.github/scripts/**/*.mjs', 'scripts/**/*.mjs'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
);
