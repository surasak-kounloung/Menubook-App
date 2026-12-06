import coreWebVitals from 'eslint-config-next/core-web-vitals'
import typescript from 'eslint-config-next/typescript'

// eslint-config-next 16 ships flat configs; they are used as they are, without FlatCompat.
const eslintConfig = [
  ...coreWebVitals,
  ...typescript,
  {
    rules: {
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          args: 'after-used',
          ignoreRestSiblings: false,
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^(_|ignore)',
        },
      ],
    },
  },
  {
    // Spec 4.3: every image size is made when the image is uploaded, never when a page is opened, so the public pages
    // use plain <img> with those files instead of next/image.
    files: ['src/components/public/**'],
    rules: {
      '@next/next/no-img-element': 'off',
    },
  },
  {
    ignores: [
      '.next/',
      'src/payload-types.ts',
      'src/payload-generated-schema.ts',
      // Written by `payload migrate:create`; regenerated, never edited by hand.
      'src/migrations/',
      'playwright-report/',
      'test-results/',
      '.tmp/',
      'media/',
    ],
  },
]

export default eslintConfig
