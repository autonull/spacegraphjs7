import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { boot } from './boot';
import { runProofTour, createTeaserSteps } from './proof-utils';

const OUT = process.env.SG_DURABLE_SHOTS ?? resolve(import.meta.dirname, '../proof');
mkdirSync(OUT, { recursive: true });

test.skip(!process.env.SG_DURABLE_PROOF, 'capture-only: SG_DURABLE_PROOF=1');
test.use({ video: { mode: 'on', size: { width: 1280, height: 800 } } });
test.setTimeout(600_000);

test('teaser tour: prompt → fork → approve → time-travel', async ({ page }) => {
  const errors = await boot(page, '?shot=basic-turn');
  await runProofTour(page, createTeaserSteps(), { timeStretch: 1 });
  expect(errors).toEqual([]);
});
