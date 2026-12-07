import { LIBRARY_CONTRACT_VERSION } from './library';
import type { ManifestEntry } from './types';

/** The three host-owned axes a permalink can share; codecs and config UI use the same ids. */
export const SURFACE_AXIS_IDS = ['profile', 'modules', 'policy'] as const;
export type SurfaceAxisID = (typeof SURFACE_AXIS_IDS)[number];

/** Host-owned values for the shareable axes. */
export interface SurfaceValues {
    readonly profiles: readonly string[];
    readonly modules: readonly string[];
    readonly policies: readonly string[];
}

/** One declaration of the shareable axes; hosts supply values, ids and metadata stay fixed. */
export function surfaceEntries(values: SurfaceValues): ManifestEntry[] {
    const firstProfile = values.profiles[0];
    return [
        {
            id: 'profile',
            values: values.profiles,
            source: 'profile/PROFILES',
            minContractVersion: LIBRARY_CONTRACT_VERSION,
            ...(firstProfile !== undefined ? { default: firstProfile } : {}),
        },
        {
            id: 'modules',
            values: values.modules,
            source: 'profile/PROFILES modules',
            minContractVersion: LIBRARY_CONTRACT_VERSION,
        },
        {
            id: 'policy',
            values: values.policies,
            source: 'host/named policies',
            minContractVersion: LIBRARY_CONTRACT_VERSION,
        },
    ];
}
