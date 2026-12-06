import { describe, expect, it } from 'vitest';
import { RENDERER_STRATEGIES } from '@spacegraphjs/adapter';
import {
    buildManifest,
    contractFloor,
    EXAMPLE_PRESETS,
    minContractVersion,
    surfaceEntries,
    supportsContract,
    SURFACE_AXIS_IDS,
} from '@spacegraphjs/config';
import { LIBRARY_CONTRACT_VERSION, libraryManifest } from '@spacegraphjs/config/library';
import { CARD_FACINGS, DEPTH_MODES, EMPHASIS_CHANNELS, PROJECTIONS } from '@spacegraphjs/renderer';
import { DEPTH_AXES } from 'spacegraphjs/depth';
import { EDGE_RUNG_IDS } from 'spacegraphjs/edges/ladder';
import { LAYOUT_REGISTRY } from 'spacegraphjs/layout-registry';
import { CAMERA_VERBS, MOTION_VERBS } from 'spacegraphjs/motion';
import { DEFAULT_RUNG_IDS } from 'spacegraphjs/representations';
import { SALIENCE_SIGNAL_IDS } from 'spacegraphjs/salience';
import { SCENE_FEATURES, SENSORY_SEAMS } from 'spacegraphjs/world';
import { WIDGET_SLOTS } from 'spacegraphjs/widgets';

const manifest = libraryManifest();
const values = (axis: string): string[] =>
    manifest.entries.find((entry) => entry.id === axis)?.values.map(String) ?? [];

describe('library capability manifest', () => {
    it('lists every value owned by the library registries', () => {
        expect(values('projection')).toEqual([...PROJECTIONS]);
        expect(values('depth')).toEqual([...DEPTH_MODES]);
        expect(values('cardFacing')).toEqual([...CARD_FACINGS]);
        expect(values('layout')).toEqual(LAYOUT_REGISTRY.map((entry) => entry.id));
        expect(values('rendererStrategy')).toEqual([...RENDERER_STRATEGIES]);
        expect(values('lod')).toEqual([...DEFAULT_RUNG_IDS]);
        expect(values('edgeLod')).toEqual([...EDGE_RUNG_IDS]);
        expect(values('salience')).toEqual(['none', ...SALIENCE_SIGNAL_IDS, 'combined']);
        expect(values('emphasis')).toEqual(['none', ...EMPHASIS_CHANNELS]);
        expect(values('widgets')).toEqual(['none', ...WIDGET_SLOTS, 'max']);
        expect(values('motionVerb')).toEqual(['none', ...MOTION_VERBS]);
        expect(values('cameraVerb')).toEqual([...CAMERA_VERBS]);
        expect(values('depthAxis')).toEqual([...DEPTH_AXES]);
        expect(values('sceneFeature')).toEqual(['none', ...SCENE_FEATURES, 'all']);
        expect(values('sensory')).toEqual([...SENSORY_SEAMS]);
    });

    it('declares every axis an example preset touches', () => {
        const ids = new Set(manifest.entries.map((entry) => entry.id));
        for (const preset of EXAMPLE_PRESETS) {
            for (const axis of Object.keys(preset.values)) expect(ids.has(axis)).toBe(true);
        }
    });

    it('gives every entry a source and declares reduced-motion behavior where relevant', () => {
        for (const entry of manifest.entries) {
            expect(entry.source.length).toBeGreaterThan(0);
            expect(entry.values.length).toBeGreaterThan(0);
        }
        expect(manifest.entries.find((entry) => entry.id === 'depth')?.reducedMotion).toBeTruthy();
    });

    it('records the first contract version of every capability', () => {
        for (const entry of manifest.entries) expect(entry.minContractVersion).toBeTruthy();
        expect(minContractVersion(manifest, 'emphasis')).toBe('1.1.0');
        expect(minContractVersion(manifest, 'widgets')).toBe('1.2.0');
        expect(minContractVersion(manifest, 'motionVerb')).toBe('1.3.0');
        expect(contractFloor(manifest)).toBe('1.3.0');
    });

    it('declares the shareable surface axes once for codecs and config UI', () => {
        const surface = surfaceEntries({
            profiles: ['chat', 'operator', 'studio'],
            modules: ['console', 'lens'],
            policies: ['logs', 'documents'],
        });
        expect(surface.map((entry) => entry.id)).toEqual([...SURFACE_AXIS_IDS]);
        expect(surface[0]?.values).toEqual(['chat', 'operator', 'studio']);
        expect(surface[0]?.default).toBe('chat');
        expect(surface[1]?.values).toEqual(['console', 'lens']);
        expect(surface[2]?.values).toEqual(['logs', 'documents']);
        for (const entry of surface) {
            expect(entry.source.length).toBeGreaterThan(0);
            expect(entry.minContractVersion).toBe(LIBRARY_CONTRACT_VERSION);
        }
    });

    it('gates host versions with the manifest contract floor', () => {
        expect(supportsContract(libraryManifest(), '1.3.0')).toBe(true);
        expect(supportsContract(libraryManifest(), '1.2.0')).toBe(false);
        const surface = buildManifest(
            LIBRARY_CONTRACT_VERSION,
            surfaceEntries({
                profiles: ['chat'],
                modules: ['console'],
                policies: ['logs'],
            }),
        );
        expect(contractFloor(surface)).toBe(LIBRARY_CONTRACT_VERSION);
        expect(supportsContract(surface, '1.3.0')).toBe(false);
        expect(supportsContract(surface, LIBRARY_CONTRACT_VERSION)).toBe(true);
    });

    it('reflects a registry addition without library manifest edits', () => {
        const extra = { id: 'probe', name: 'Probe', description: 'test' };
        LAYOUT_REGISTRY.push(extra);
        try {
            const updated = libraryManifest().entries.find((entry) => entry.id === 'layout');
            expect(updated?.values).toContain('probe');
        } finally {
            LAYOUT_REGISTRY.splice(LAYOUT_REGISTRY.indexOf(extra), 1);
        }
    });
});
