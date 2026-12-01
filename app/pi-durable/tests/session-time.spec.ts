import { expect, test, type Page } from '@playwright/test';
import { boot, call, openPanel } from './boot';

const EPOCH = Date.UTC(2030, 0, 1, 12, 0);

const record = (id: string, updatedAt = EPOCH) => ({
    id,
    status: 'idle',
    agent: null,
    name: id,
    preview: '',
    content: '',
    recap: 'No committed messages',
    messages: 1,
    updatedAt,
    watched: false,
    parentID: undefined,
});

const expected = (page: Page, locale: string): Promise<string> =>
    page.evaluate(
        ({ epoch, locale }) =>
            new Intl.DateTimeFormat(locale, {
                dateStyle: 'medium',
                timeStyle: 'short',
            }).format(epoch),
        { epoch: EPOCH, locale },
    );

const showSession = async (page: Page, lang: string, updatedAt = EPOCH) => {
    const errors = await boot(page, `?shot=basic-turn${lang ? `&lang=${lang}` : ''}`);
    await call(page, 'setSessionBrowser', [record('clock', updatedAt)]);
    await openPanel(page, 'Sessions');
    const row = page.locator('#session-list .session-row[data-session="clock"]');
    await expect(row).toBeVisible();
    return { errors, row };
};

test('the session browser shows readable time and keeps the exact instant', async ({ page }) => {
    const { errors, row } = await showSession(page, '');
    const stamp = row.locator('.session-meta time');
    await expect(stamp).toHaveAttribute('datetime', new Date(EPOCH).toISOString());
    await expect(stamp).toHaveText(await expected(page, 'en'));
    await expect(row.locator('.session-meta')).not.toContainText('T12:00');
    expect(errors).toEqual([]);
});

test('lang localises the committed session time', async ({ page }) => {
    const { errors, row } = await showSession(page, 'de');
    await expect(row.locator('.session-meta time')).toHaveText(await expected(page, 'de'));
    expect(errors).toEqual([]);
});

test('an absent time stays honestly unknown', async ({ page }) => {
    const { errors, row } = await showSession(page, '', 0);
    await expect(row.locator('.session-meta')).toContainText('no timestamp');
    await expect(row.locator('.session-meta time')).toHaveCount(0);
    expect(errors).toEqual([]);
});
