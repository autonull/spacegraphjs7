import { expect, test } from '@playwright/test';
import { DEMOS } from '../../app/demo/src/registry.js';
import { bootEntry, EXPECTED_ERRORS, htmlDemoIds, isExpectedError } from './demo-harness.js';

test.describe('Demo Console Error Detection', () => {
    htmlDemoIds.forEach((demo) => {
        test(`HTML demo: ${demo} - should have no console errors`, async ({ page }) => {
            const errors: string[] = [];

            page.on('console', (msg) => {
                if (msg.type() === 'error' && !isExpectedError(msg.text(), EXPECTED_ERRORS.basic)) {
                    errors.push(msg.text());
                }
            });

            page.on('pageerror', (error) => {
                if (!isExpectedError(error.message, EXPECTED_ERRORS.basic)) {
                    errors.push(error.message);
                }
            });

            const entry = DEMOS.find(
                (candidate) => candidate.kind === 'html' && candidate.id === demo,
            )!;
            await bootEntry(page, entry, { viewport: false });
            await page.waitForTimeout(3000);

            if (errors.length > 0) {
                console.error(`Console errors detected in ${demo}:\n`, errors.join('\n'));
            }
            expect(errors).toEqual([]);
        });
    });
});
