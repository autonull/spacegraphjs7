# Interaction Tours

Scripted tours with video recording and ergonomics validation.

## Available Tours

| Demo           | Description                                    | Vision Gates         |
| -------------- | ---------------------------------------------- | -------------------- |
| Explorer       | Layout switching (freeform → timeline → force) | Overlaps=0, Score≥85 |
| Showcase       | Capability gallery walkthrough                 | Overlaps=0, Score≥80 |
| Source Graph   | Code structure navigation                      | Overlaps=0, Score≥80 |
| Window Desktop | Multi-window management                        | Overlaps=0, Score≥75 |

## Running Tours

```bash
# Run all tours
pnpm demo:tour

# Run specific tour
pnpm exec playwright test --config playwright.config.ts --project=tour --grep="explorer"
```

## Tour Structure

Each tour is a standard Playwright test in `app/demo/tests/tours/*.tour.spec.ts`:

```typescript
test('explorer comprehensive tour', async ({ page }) => {
    await page.goto(demoPath('explorer'), { waitUntil: 'networkidle' });

    // Keyframe screenshots
    await expect(page).toHaveScreenshot('explorer-initial.png');

    // Layout switch with animation wait
    await page.locator('[data-layout="timeline"]').click();
    await page.waitForTimeout(500);
    await expect(page).toHaveScreenshot('explorer-timeline.png');

    // Vision gate validation
    const vision = createVisionAssert(page);
    await vision.noOverlap();
    await vision.expectedLayoutScore(85);
});
```

## Artifacts

- **Video**: `test-results/tours-*/video.webm`
- **Trace**: `test-results/tours-*/trace.zip` (open in trace.playwright.dev)
- **Screenshots**: `test-results/tours-*/*.png`

## CI Integration

Tours run on `main` branch and scheduled builds. Videos and traces uploaded as artifacts.
