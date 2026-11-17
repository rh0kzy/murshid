// Flat ESLint config (eslint 9 + typescript-eslint). Formatting is owned by Prettier.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // NOTE: not enforced — decorator-based DI needs constructor param
      // classes as runtime values, so type-only imports break Nest injection.
      // '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': 'error',
    },
  },
);
