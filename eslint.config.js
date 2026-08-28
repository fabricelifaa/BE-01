/**
 * Flat ESLint config.
 *
 * `eslint-plugin-security` is here as a static vulnerability check, not as
 * style enforcement: it flags eval-like calls, non-literal filesystem paths,
 * unsafe regular expressions and object-injection sinks.
 */
import js from '@eslint/js';
import globals from 'globals';
import security from 'eslint-plugin-security';

export default [
  { ignores: ['node_modules/**', 'coverage/**', 'ai-version/**'] },

  js.configs.recommended,
  security.configs.recommended,

  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      'no-console': 'warn',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'smart'],
      'prefer-const': 'error',
      'no-var': 'error',

      // The repository and cache index by validated integer ids and by keys we
      // build ourselves, so this rule only produces noise here.
      'security/detect-object-injection': 'off',
    },
  },

  {
    files: ['tests/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-console': 'off' },
  },
];
