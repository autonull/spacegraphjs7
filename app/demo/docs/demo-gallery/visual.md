# Visual Regression

Automated visual regression testing for all 108 demos.

## Baseline Capture

```bash
# Initial capture (creates baselines)
pnpm demo:visual:update

# Regression test (compares against baselines)
pnpm demo:visual
```

## Test Definition

Located at `app/demo/tests/demo-screenshots.spec.ts`:

```typescript
for (const demo of DEMOS) {
    test(`screenshot: ${demo.id}`, async ({ page }) => {
        await page.goto(demoPath(demo.id), { waitUntil: 'networkidle' });
        await page.waitForFunction(() => document.readyState === 'complete', undefined, {
            timeout: 15_000,
        });

        await expect(page).toHaveScreenshot(`${demo.id}.png`, {
            maxDiffPixels: 100,
            threshold: 0.1,
        });
    });
}
```

## Configuration

In `app/demo/playwright.config.ts`:

```typescript
projects: [
    {
        name: 'visual',
        use: { ...devices['Desktop Chrome'] },
        grep: /screenshot:/,
    },
],
snapshotDir: './test-results/baselines',
snapshotPathTemplate: '{snapshotDir}/{arg}{ext}',
```

## Baselines

108 baseline images committed to git in `app/demo/test-results/baselines/`:

| Demo          | Size   | Category |
| ------------- | ------ | -------- |
| explorer.png  | ~87KB  | core     |
| showcase.png  | ~120KB | core     |
| layouts.png   | ~95KB  | layout   |
| vision-ai.png | ~65KB  | plugins  |
| ...           | ...    | ...      |

## Thresholds

| Parameter       | Value | Rationale                          |
| --------------- | ----- | ---------------------------------- |
| `maxDiffPixels` | 100   | Ignore minor rendering differences |
| `threshold`     | 0.1   | Perceptual diff tolerance (10%)    |
| `retries`       | 1     | Handle flaky animations            |

## Updating Baselines

```bash
# Update all baselines
pnpm demo:visual:update

# Update specific demo
UPDATE_BASELINES=1 pnpm exec playwright test --config playwright.config.ts --project=visual --grep="screenshot: explorer"
```

## CI Integration

- Runs on every PR (`demo:visual`)
- Fails on visual differences
- Uploads diff images as artifacts
- Posts summary to PR
