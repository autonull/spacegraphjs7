import { describe, expect, it } from 'vitest';
import {
    commandsAt,
    modulesAt,
    profileByID,
    PROFILES,
    scaleAt,
    supports,
} from '../src/profile';

describe('surface profiles', () => {
    it('declares one continuum of presets with no second renderer', () => {
        expect(PROFILES.map((profile) => profile.id)).toEqual(['chat', 'operator', 'studio']);
        expect(profileByID('unknown').id).toBe('studio');
        expect(PROFILES.every((profile) => profile.layout === 'grid')).toBe(true);
    });

    it('gates chrome by capability, never facts', () => {
        const operator = profileByID('operator');
        const gated = operator.modules.filter((entry) => supports(entry, {}));
        expect(gated.some((entry) => entry.id === 'taskPanel')).toBe(false);
        expect(gated.some((entry) => entry.id === 'inspector')).toBe(true);
        const live = { orchestration: true };
        expect(commandsAt(operator, live)).toContain('approve');
        expect(commandsAt(operator, {})).not.toContain('approve');
        expect(commandsAt(operator, live).length).toBe(
            new Set(commandsAt(operator, live)).size,
        );
    });

    it('maps zoom to a rung and band without changing state', () => {
        expect(scaleAt(0.01)).toEqual({ rung: 'cosmos', band: 'dot' });
        expect(scaleAt(0.4)).toEqual({ rung: 'territory', band: 'chip' });
        expect(scaleAt(1)).toEqual({ rung: 'passage', band: 'card' });
        expect(scaleAt(10)).toEqual({ rung: 'grain', band: 'monument' });
        expect(modulesAt(profileByID('chat'), 'dot', {})).toEqual([
            expect.objectContaining({ id: 'breadcrumb' }),
        ]);
    });
});
