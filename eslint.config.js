// ESLint flat config: JS/TS recommended + React Hooks.
// Type-aware rules are intentionally not enabled (they need a full
// type-checker program per lint run); `bun run lint` runs `tsc --noEmit`
// alongside ESLint, so type errors are still covered.
//
// The React Compiler rules from react-hooks/recommended (immutability,
// purity) stay enabled globally. R3F scene components that mutate three.js
// objects imperatively in useFrame carry a per-file eslint-disable with a
// justification at the top of the file instead of a blanket rule opt-out.
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Allow intentionally unused bindings when prefixed with `_`
      // (e.g. destructuring to omit a field).
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    // Build/test tooling runs in Node, not the browser.
    files: ['*.config.{js,ts}', 'eslint.config.js'],
    languageOptions: {
      globals: globals.node,
    },
  },
);
