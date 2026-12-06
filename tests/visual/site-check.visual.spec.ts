import path from 'node:path'

import { expect, test } from '@playwright/test'

import { checkSite } from '@/cli/checkSite'

test('every legacy URL answers 200 from the app, with no image from outside and no broken image', async () => {
  test.setTimeout(300_000)
  const result = await checkSite({ baseUrl: 'http://localhost:3000', legacyRoot: path.resolve('..') })
  console.log(`site check: ${result.pages} pages, ${result.images} images, ${result.problems.length} problems`)
  expect(result.problems).toEqual([])
  expect(result.pages).toBe(73)
})
