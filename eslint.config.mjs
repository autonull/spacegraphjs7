// Advisory until typescript-eslint supports TypeScript 7 (upstream #10940); see docs/CONTRIBUTING.md.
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
