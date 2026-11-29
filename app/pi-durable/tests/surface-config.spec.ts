import { expect, test } from '@playwright/test';
import { decodeAddress, encodeAddress } from '../src/address';
import { boot, call } from './boot';

test('shareable profile, modules and policy round-trip through every address format', async ({
    page,
}) => {
    const errors = await boot(page, '?shot=basic-turn');
    const shared = { profile: 'chat', modules: 'console,lens', policy: 'documents' } as const;
    await call(page, 'applyAddress', encodeAddress(shared));
    expect(await call<string>(page, 'profile')).toBe('chat');
    expect(await call<string[]>(page, 'modules')).toEqual(['console', 'lens']);
    expect(await call<string>(page, 'policy')).toBe('documents');
    const compact = await call<string>(page, 'compactAddress');
    expect(decodeAddress(compact.slice(compact.indexOf('at=') + 3))).toMatchObject(shared);

    await call(page, 'setProfile', 'operator');
    await call(page, 'setModules', ['inspector']);
    await call(page, 'consoleProfile', 'big-text');
    const permalink = await call<string>(page, 'permalink');
    const params = new URLSearchParams(permalink.split('?')[1]);
    expect(params.get('profile')).toBe('operator');
    expect(params.get('modules')).toBe('inspector');
    expect(params.get('policy')).toBe('big-text');
    expect(errors).toEqual([]);
});
