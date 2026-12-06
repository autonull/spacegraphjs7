// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { GRAPH_LAYOUTS } from '../src/graph-layout';
import { POLICY_SCHEMA } from '../src/policy';
import { uiComparison } from '../src/ui/evidence';
import {
    UI_PRESETS,
    applyUIPreset,
    isUIPresetID,
    uiPresetById,
    type UIPresetTarget,
} from '../src/ui/presets';

const calls = () => {
    const log: string[] = [];
    const target: UIPresetTarget = {
        setPolicyLayer: (layer, values) =>
            log.push(`layer:${layer}:${Object.keys(values).join(',')}`),
        setGraphLayout: (mode) => log.push(`layout:${mode}`),
        setGraphLayoutAligned: (aligned) => log.push(`aligned:${aligned}`),
        setRibbonCorridor: (enabled) => log.push(`ribbon:${enabled}`),
        setGraphMorph: (enabled) => log.push(`morph:${enabled}`),
        setContinuity: (enabled) => log.push(`continuity:${enabled}`),
        setFieldTargets: (enabled) => log.push(`fieldTargets:${enabled}`),
        setTranscriptCollapsed: (collapsed) => log.push(`transcript:${collapsed}`),
    };
    return { log, target };
};

describe('UI preset catalogue', () => {
    it('names unique ids and only uses existing knobs and graph views', () => {
        expect(new Set(UI_PRESETS.map((entry) => entry.id)).size).toBe(UI_PRESETS.length);
        const knobs = new Set(POLICY_SCHEMA.knobs.map((knob) => knob.id));
        for (const entry of UI_PRESETS) {
            for (const id of Object.keys(entry.knobs))
                expect(knobs.has(id), `${entry.id}: ${id}`).toBe(true);
            const layout = entry.flags?.graphLayout;
            if (layout) expect(GRAPH_LAYOUTS).toContain(layout);
            expect(entry.gates.length).toBeGreaterThan(0);
        }
    });

    it('resolves ids without guessing', () => {
        expect(uiPresetById('compact')?.title).toBe('Compact chrome');
        expect(uiPresetById('missing')).toBeUndefined();
        expect(isUIPresetID('full')).toBe(true);
        expect(isUIPresetID('')).toBe(false);
    });
});

describe('applyUIPreset', () => {
    it('applies the knob bundle at the experiment layer and declares a chrome', () => {
        const { log, target } = calls();
        const applied = applyUIPreset('compact', target);
        expect(applied?.chrome).toBe('compact');
        expect(log[0]).toBe(
            'layer:experiment:navigation.minimap,navigation.trail,navigation.breadcrumbs',
        );
        expect(log).toContain('transcript:false');
    });

    it('declares readable chrome without a renderer knob', () => {
        const { target } = calls();
        const applied = applyUIPreset('readable', target);
        expect(applied?.chrome).toBe('readable');
        expect(applied?.knobs).toEqual({});
        expect(uiPresetById('readable')?.gates).toContain('shell');
    });

    it('applies graph flags through existing view setters', () => {
        const { log, target } = calls();
        applyUIPreset('morph', target);
        expect(log).toContain('morph:false');
        expect(log.at(-1)).toBe('morph:true');
    });

    it('clears earlier view flags when a later preset omits them', () => {
        const { log, target } = calls();
        applyUIPreset('morph', target);
        const next = log.length;
        applyUIPreset('full', target);
        expect(log.slice(next)).toContain('morph:false');
        expect(log.slice(next)).not.toContain('morph:true');
    });

    it('applies the continuity grammar flag without a new knob', () => {
        const { log, target } = calls();
        const applied = applyUIPreset('continuity', target);
        expect(applied?.flags?.continuity).toBe(true);
        expect(applied?.knobs['theme.backdrop']).toBe('flat');
        expect(log).toContain('continuity:true');
    });

    it('keeps solved-target fields separate from the continuity grammar', () => {
        const { log, target } = calls();
        const field = applyUIPreset('field-targets', target);
        expect(field?.flags?.fieldTargets).toBe(true);
        expect(field?.flags?.continuity).toBeUndefined();
        expect(log).toContain('fieldTargets:true');
        expect(log).not.toContain('continuity:true');
    });

    it('leaves the target untouched for an unknown id', () => {
        const { log, target } = calls();
        expect(applyUIPreset('missing', target)).toBeUndefined();
        expect(log).toEqual([]);
    });
});

describe('UI comparison scaffolding', () => {
    it('emits one pending ADR decision per non-incumbent preset', () => {
        const comparison = uiComparison(UI_PRESETS, '2026-11-22');
        expect(comparison.recorded).toBe('2026-11-22');
        expect(comparison.decisions.map((decision) => decision.id)).not.toContain('ui-preset-full');
        expect(comparison.decisions).toHaveLength(UI_PRESETS.length - 1);
        for (const decision of comparison.decisions) {
            expect(decision.status).toContain('default not flipped');
            expect(decision.data).toBe('docs/screenshots/labs/ui-presets/comparison.json');
            expect(decision.gates.length).toBeGreaterThan(0);
            expect(decision.incumbentImage).toContain('/incumbent.png');
            expect(decision.variantImage).toContain('/variant.png');
            expect(decision.images).toContain('pending');
            expect(decision.decision).toContain('pending human review');
        }
    });
});
