import js from '@eslint/js';
import security from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';

// Installed by clonk. Recommended rules for JavaScript and TypeScript plus eslint-plugin-security,
// so one `eslint .` covers lint and static security checks.
export default [
  { ignores: ['dist/', 'coverage/', 'node_modules/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  security.configs.recommended,
];
