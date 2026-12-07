// typescript-eslint throws on load under TypeScript 7 (upstream #10940), so the
// root `typescript` devDependency is pinned to 6.x; see docs/CONTRIBUTING.md.
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
    eslint.configs.recommended,
    ...tseslint.configs.recommended,
    {
        ignores: ['dist/', 'node_modules/'],
    },
    {
        rules: {
            '@typescript-eslint/no-explicit-any': 'off',
            '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
            'no-constant-condition': ['warn', { checkLoops: false }],
        },
    },
);
