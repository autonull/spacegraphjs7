import { expect, test, type Page } from '@playwright/test';
import { bootConsole } from './boot';

const PALETTE = [
    '--bg',
    '--panel',
    '--line',
    '--text',
    '--muted',
    '--accent',
    '--selection',
    '--ring',
    '--ok',
    '--warn',
    '--error',
] as const;
type Token = (typeof PALETTE)[number];

const ROLE_TOKEN: Readonly<Record<string, Token>> = {
    user: '--selection',
    assistant: '--ok',
    system: '--muted',
};
const KIND_TOKEN: Readonly<Record<string, Token>> = {
    action: '--accent',
    boundary: '--warn',
    state: '--muted',
    approval: '--selection',
};
const CHIP_TOKEN: Readonly<Record<string, Token>> = {
    tool: '--accent',
    action: '--accent',
    approval: '--selection',
    error: '--error',
};

const channels = (value: string): readonly number[] => {
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (match)
        return match[1]!
            .split(',')
            .slice(0, 3)
            .map((part) => Number(part.trim()));
    const hex = value.trim().replace('#', '');
    const full = hex.length === 3 ? [...hex].map((part) => part + part).join('') : hex;
    return [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16));
};

const luminance = (value: string): number => {
    const [r, g, b] = channels(value).map((channel) => {
        const unit = channel / 255;
        return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

const contrast = (left: string, right: string): number => {
    const [high, low] = [luminance(left), luminance(right)].sort((a, b) => b - a);
    return (high! + 0.05) / (low! + 0.05);
};

const rgbKey = (value: string): string => channels(value).join(',');

const palette = (page: Page): Promise<Record<Token, string>> =>
    page.evaluate(
        (names) => {
            const style = getComputedStyle(document.documentElement);
            return Object.fromEntries(
                names.map((name) => [name, style.getPropertyValue(name).trim()]),
            );
        },
        [...PALETTE],
    ) as Promise<Record<Token, string>>;

type LineAccent = {
    readonly role: string;
    readonly kind: string;
    readonly status: string;
    readonly accent: string;
};

const lineAccents = (page: Page): Promise<LineAccent[]> =>
    page.locator('#canvas .sg-terminal-line').evaluateAll((lines) =>
        lines.map((line) => {
            const gutter = line.querySelector('.tg-gutter') ?? line;
            return {
                role: line.getAttribute('data-role') ?? '',
                kind: line.getAttribute('data-kind') ?? '',
                status: line.getAttribute('data-status') ?? '',
                accent: getComputedStyle(gutter).color,
            };
        }),
    );

const expectedToken = (line: LineAccent): Token =>
    line.status === 'failed'
        ? '--error'
        : (KIND_TOKEN[line.kind] ?? ROLE_TOKEN[line.role] ?? '--muted');

const chipAccents = (
    page: Page,
): Promise<readonly { readonly kind: string; readonly accent: string }[]> =>
    page.locator('#canvas .sg-grow-chip').evaluateAll((chips) =>
        chips.map((chip) => ({
            kind: chip.getAttribute('data-kind') ?? '',
            accent: getComputedStyle(chip).borderLeftColor,
        })),
    );

const badgeBorders = (page: Page): Promise<readonly string[]> =>
    page
        .locator('#status-badges .badge')
        .evaluateAll((badges) => badges.map((badge) => getComputedStyle(badge).borderTopColor));

const expectContrast = (
    foreground: string,
    background: string,
    label: string,
    minRatio = 4.5,
): void => {
    const ratio = contrast(foreground, background);
    expect(
        ratio,
        `${label} contrast ${ratio.toFixed(2)}:1 (min ${minRatio}:1)`,
    ).toBeGreaterThanOrEqual(minRatio);
};

const assertTokenPalette = async (page: Page): Promise<void> => {
    const tokens = await palette(page);
    const lines = await lineAccents(page);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
        const token = expectedToken(line);
        expect(rgbKey(line.accent), `${line.role || line.kind}/${line.status} → ${token}`).toBe(
            rgbKey(tokens[token]),
        );
    }

    // Text contrast on backgrounds (AA: 4.5:1)
    expectContrast(tokens['--text'], tokens['--bg'], '--text on --bg');
    expectContrast(tokens['--text'], tokens['--panel'], '--text on --panel');
    expectContrast(tokens['--muted'], tokens['--bg'], '--muted on --bg');
    expectContrast(tokens['--muted'], tokens['--panel'], '--muted on --panel');

    // Accent & status colors on backgrounds (AA: 4.5:1)
    for (const token of ['--selection', '--ok', '--accent', '--warn', '--error'] as const) {
        expectContrast(tokens[token], tokens['--bg'], `${token} on --bg`);
        expectContrast(tokens[token], tokens['--panel'], `${token} on --panel`);
    }

    // Focus ring contrast (AA: 3:1 for UI components)
    expectContrast(tokens['--ring'], tokens['--bg'], '--ring on --bg', 3);
    expectContrast(tokens['--ring'], tokens['--panel'], '--ring on --panel', 3);

    // Border contrast (AA: 3:1 for UI components)
    expectContrast(tokens['--line'], tokens['--bg'], '--line on --bg', 3);
    expectContrast(tokens['--line'], tokens['--panel'], '--line on --panel', 3);

    // Button contrasts
    for (const selector of ['#prompt-submit', '.action.primary']) {
        const style = await page
            .locator(selector)
            .first()
            .evaluate((element) => {
                const computed = getComputedStyle(element);
                return { color: computed.color, background: computed.backgroundColor };
            });
        expectContrast(style.color, style.background, selector);
    }

    // Badge borders should not use legacy hardcoded colors
    const legacy = new Set(['#40563c', '#655130', '#663a35'].map(rgbKey));
    const borders = await badgeBorders(page);
    expect(borders.length).toBeGreaterThan(0);
    for (const border of borders) expect(legacy.has(rgbKey(border))).toBe(false);

    // Grow chips map to semantic tokens
    await page.keyboard.press('x');
    await expect(page.locator('#canvas .sg-grow-chip').first()).toBeVisible();
    const chips = await chipAccents(page);
    for (const chip of chips) {
        const token = CHIP_TOKEN[chip.kind];
        if (!token) continue;
        expect(rgbKey(chip.accent), `grow chip ${chip.kind} → ${token}`).toBe(
            rgbKey(tokens[token]),
        );
    }
};

test('the light theme derives every accent from a semantic token', async ({ page }) => {
    const errors = await bootConsole(page, '?shot=basic-turn&theme=light');
    await assertTokenPalette(page);
    expect(errors).toEqual([]);
});

test('the dark theme keeps the same token mapping', async ({ page }) => {
    const errors = await bootConsole(page);
    await assertTokenPalette(page);
    expect(errors).toEqual([]);
});
