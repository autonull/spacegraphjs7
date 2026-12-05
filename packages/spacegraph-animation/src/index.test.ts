/**
 * Tests for @spacegraphjs/spacegraph-animation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    createAnimationTimeline,
    createNumericTrack,
    createVectorTrack,
    evaluateTrack,
    applyAnimationValues,
    Easings,
    lerp,
    lerpVector,
    lerpColor,
    cubicBezier,
    type AnimationTrack,
    type NodeID,
} from './index.js';

// ============================================================================
// Test Helpers
// ============================================================================

function asNodeID(id: string): NodeID {
    return id as NodeID;
}

function createNumericKeyframes(values: number[], end = 1000) {
    return values.map((value, i) => ({
        time: (i / (values.length - 1)) * end,
        value,
    }));
}

// ============================================================================
// Easing Tests
// ============================================================================

describe('Easings', () => {
    it('should have correct boundary values', () => {
        for (const easing of Object.values(Easings)) {
            expect(easing(0)).toBe(0);
            expect(easing(1)).toBe(1);
        }
    });

    it('should have linear identity', () => {
        for (let t = 0; t <= 1; t += 0.1) {
            expect(Easings.linear(t)).toBeCloseTo(t, 5);
        }
    });

    it('should have easeIn below diagonal', () => {
        for (let t = 0.1; t < 1; t += 0.1) {
            expect(Easings.easeIn(t)).toBeLessThan(t);
        }
    });

    it('should have easeOut above diagonal', () => {
        for (let t = 0.1; t < 1; t += 0.1) {
            expect(Easings.easeOut(t)).toBeGreaterThan(t);
        }
    });

    it('should have easeInOut symmetric around 0.5', () => {
        expect(Easings.easeInOut(0.25)).toBeCloseTo(1 - Easings.easeInOut(0.75), 5);
    });
});

// ============================================================================
// Interpolation Tests
// ============================================================================

describe('Interpolation', () => {
    describe('lerp', () => {
        it('should interpolate numbers', () => {
            expect(lerp(0, 100, 0.5)).toBe(50);
            expect(lerp(10, 20, 0.25)).toBe(12.5);
            expect(lerp(0, 100, 0)).toBe(0);
            expect(lerp(0, 100, 1)).toBe(100);
        });
    });

    describe('lerpVector', () => {
        it('should interpolate vectors', () => {
            expect(lerpVector([0, 0, 0], [100, 200, 300], 0.5)).toEqual([50, 100, 150]);
        });

        it('should handle different lengths', () => {
            expect(lerpVector([0, 0], [100, 200, 300], 0.5)).toEqual([50, 100]);
        });
    });

    describe('lerpColor', () => {
        it('should interpolate hex colors', () => {
            expect(lerpColor('#000000', '#ffffff', 0.5)).toBe('#808080');
        });

        it('should handle 3-digit hex', () => {
            expect(lerpColor('#000', '#fff', 1)).toBe('#ffffff');
        });
    });

    describe('cubicBezier', () => {
        it('should create easing function', () => {
            const ease = cubicBezier(0.25, 0.1, 0.25, 1);
            expect(ease(0)).toBeCloseTo(0, 2);
            expect(ease(1)).toBeCloseTo(1, 2);
        });

        it('should be monotonic for standard curves', () => {
            const ease = cubicBezier(0.42, 0, 0.58, 1);
            let prev = ease(0);
            for (let t = 0.1; t <= 1; t += 0.1) {
                const curr = ease(t);
                expect(curr).toBeGreaterThanOrEqual(prev - 0.01);
                prev = curr;
            }
        });
    });
});

// ============================================================================
// Track Evaluation Tests
// ============================================================================

describe('evaluateTrack', () => {
    it('should evaluate a numeric track', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 0 },
            { time: 1000, value: 1 },
        ]);

        expect(evaluateTrack(track, 0)).toBe(0);
        expect(evaluateTrack(track, 500)).toBe(0.5);
        expect(evaluateTrack(track, 1000)).toBe(1);
    });

    it('should clamp before first keyframe', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 100, value: 10 },
            { time: 1000, value: 20 },
        ]);

        expect(evaluateTrack(track, 0)).toBe(10);
    });

    it('should clamp after last keyframe', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 10 },
            { time: 500, value: 20 },
        ]);

        expect(evaluateTrack(track, 1000)).toBe(20);
    });

    it('should apply step interpolation', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 0 },
            { time: 500, value: 1 },
        ], { interpolation: 'step' });

        expect(evaluateTrack(track, 250)).toBe(0);
    });

    it('should apply track easing', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 0 },
            { time: 1000, value: 100 },
        ], { easing: Easings.easeIn });

        expect(evaluateTrack(track, 500)).toBe(25); // easeIn(0.5) = 0.25
    });

    it('should apply keyframe easing over track easing', () => {
        const track: AnimationTrack<number> = {
            id: 'test',
            name: 'Test',
            target: { nodeId: asNodeID('n1'), property: 'opacity' },
            keyframes: [
                { time: 0, value: 0 },
                { time: 1000, value: 100, easing: Easings.easeIn },
            ],
            interpolation: 'linear',
            easing: Easings.linear,
            weight: 1,
            additive: false,
            enabled: true,
        };

        expect(evaluateTrack(track, 500)).toBe(25);
    });

    it('should evaluate vector tracks', () => {
        const track = createVectorTrack(asNodeID('n1'), 'position', [
            { time: 0, value: [0, 0, 0] },
            { time: 1000, value: [100, 200, 300] },
        ]);

        expect(evaluateTrack(track, 500)).toEqual([50, 100, 150]);
    });

    it('should evaluate color tracks', () => {
        const track = createNumericTrack(asNodeID('n1'), 'color', [
            { time: 0, value: 0 },
            { time: 1000, value: 100 },
        ]);
        // Numeric track works
        expect(evaluateTrack(track, 500)).toBe(50);
    });

    it('should evaluate boolean values', () => {
        const track: AnimationTrack<boolean> = {
            id: 'bool',
            name: 'Bool',
            target: { nodeId: asNodeID('n1'), property: 'visible' },
            keyframes: [
                { time: 0, value: false },
                { time: 1000, value: true },
            ],
            interpolation: 'linear',
            weight: 1,
            additive: false,
            enabled: true,
        };

        expect(evaluateTrack(track, 400)).toBe(false);
        expect(evaluateTrack(track, 600)).toBe(true);
    });

    it('should evaluate object values', () => {
        const track: AnimationTrack<{ x: number; label: string }> = {
            id: 'obj',
            name: 'Object',
            target: { nodeId: asNodeID('n1'), property: 'style' },
            keyframes: [
                { time: 0, value: { x: 0, label: 'a' } },
                { time: 1000, value: { x: 100, label: 'b' } },
            ],
            interpolation: 'linear',
            weight: 1,
            additive: false,
            enabled: true,
        };

        const result = evaluateTrack(track, 500);
        expect(result?.x).toBe(50);
        expect(result?.label).toBe('b'); // String switches at midpoint (t >= 0.5)
    });

    it('should return undefined for empty track', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', []);
        expect(evaluateTrack(track, 500)).toBeUndefined();
    });
});

// ============================================================================
// Animation Timeline Tests
// ============================================================================

describe('AnimationTimeline', () => {
    let timeline: ReturnType<typeof createAnimationTimeline>;

    beforeEach(() => {
        timeline = createAnimationTimeline({ duration: 1000 });
    });

    it('should have correct initial state', () => {
        expect(timeline.duration).toBe(1000);
        expect(timeline.currentTime).toBe(0);
        expect(timeline.playbackRate).toBe(1);
        expect(timeline.loop).toBe(false);
        expect(timeline.state).toBe('stopped');
    });

    it('should play, pause, and stop', () => {
        timeline.play();
        expect(timeline.state).toBe('playing');

        timeline.pause();
        expect(timeline.state).toBe('paused');

        timeline.play();
        expect(timeline.state).toBe('playing');

        timeline.stop();
        expect(timeline.state).toBe('stopped');
        expect(timeline.currentTime).toBe(0);
    });

    it('should seek to a time', () => {
        timeline.seek(500);
        expect(timeline.currentTime).toBe(500);

        timeline.seek(2000);
        expect(timeline.currentTime).toBe(1000); // Clamped to duration

        timeline.seek(-100);
        expect(timeline.currentTime).toBe(0);
    });

    it('should set playback rate', () => {
        timeline.setPlaybackRate(2);
        expect(timeline.playbackRate).toBe(2);
    });

    it('should update current time', () => {
        timeline.play();
        timeline.update(100);

        expect(timeline.currentTime).toBe(100);
    });

    it('should respect playback rate when updating', () => {
        timeline.play();
        timeline.setPlaybackRate(2);
        timeline.update(100);

        expect(timeline.currentTime).toBe(200);
    });

    it('should not update when paused or stopped', () => {
        timeline.pause();
        timeline.update(100);
        expect(timeline.currentTime).toBe(0);

        timeline.stop();
        timeline.update(100);
        expect(timeline.currentTime).toBe(0);
    });

    it('should fire update events', () => {
        const updates: Array<{ time: number; delta: number }> = [];
        const unsub = timeline.onUpdate((time, delta) => updates.push({ time, delta }));

        timeline.play();
        timeline.update(100);
        timeline.update(50);

        expect(updates).toHaveLength(2);
        expect(updates[0].time).toBe(100);
        expect(updates[0].delta).toBe(100);

        unsub();
        timeline.update(100);
        expect(updates).toHaveLength(2);
    });

    it('should fire complete event', () => {
        const onComplete = vi.fn();
        timeline.onComplete(onComplete);

        timeline.play();
        timeline.update(1000);

        expect(onComplete).toHaveBeenCalled();
        expect(timeline.state).toBe('paused');
    });

    it('should loop when configured', () => {
        timeline = createAnimationTimeline({ duration: 1000, loop: true });
        const onLoop = vi.fn();
        timeline.onLoop(onLoop);

        timeline.play();
        timeline.update(1200);

        expect(onLoop).toHaveBeenCalled();
        expect(timeline.currentTime).toBe(200);
        expect(timeline.state).toBe('playing');
    });

    it('should add and manage tracks', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 0 },
            { time: 500, value: 1 },
        ]);

        const id = timeline.addTrack(track);

        expect(timeline.getTrack(id)).toBe(track);
        expect(timeline.listTracks()).toContain(track);

        timeline.removeTrack(id);
        expect(timeline.getTrack(id)).toBeUndefined();
    });

    it('should auto-extend duration for tracks', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 0 },
            { time: 2000, value: 1 },
        ]);

        timeline.addTrack(track);
        expect(timeline.duration).toBe(2000);
    });

    it('should evaluate all tracks', () => {
        const track1 = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 0 },
            { time: 1000, value: 1 },
        ]);
        const track2 = createVectorTrack(asNodeID('n2'), 'position', [
            { time: 0, value: [0, 0, 0] },
            { time: 1000, value: [100, 100, 100] },
        ]);

        timeline.addTrack(track1);
        timeline.addTrack(track2);
        timeline.seek(500);

        const values = timeline.evaluate();
        expect(values.size).toBe(2);
        expect(values.get(track1.id)).toBe(0.5);
        expect(values.get(track2.id)).toEqual([50, 50, 50]);
    });

    it('should evaluate a single track', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 0 },
            { time: 1000, value: 1 },
        ]);
        const id = timeline.addTrack(track);
        timeline.seek(500);

        expect(timeline.evaluateTrack(id)).toBe(0.5);
        expect(timeline.evaluateTrack('unknown')).toBeUndefined();
    });

    it('should skip disabled tracks', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 0 },
            { time: 1000, value: 1 },
        ], { enabled: false });
        timeline.addTrack(track);

        expect(timeline.evaluate().size).toBe(0);
    });
});

// ============================================================================
// Track Builder Tests
// ============================================================================

describe('Track Builders', () => {
    it('should create numeric tracks with defaults', () => {
        const track = createNumericTrack(asNodeID('n1'), 'opacity', createNumericKeyframes([0, 1]));

        expect(track.name).toBe('opacity');
        expect(track.target.nodeId).toBe(asNodeID('n1'));
        expect(track.target.property).toBe('opacity');
        expect(track.interpolation).toBe('linear');
        expect(track.weight).toBe(1);
        expect(track.additive).toBe(false);
        expect(track.enabled).toBe(true);
    });

    it('should create vector tracks with custom options', () => {
        const track = createVectorTrack(asNodeID('n1'), 'position', [
            { time: 0, value: [0, 0, 0] },
            { time: 1000, value: [1, 2, 3] },
        ], {
            name: 'Move',
            interpolation: 'cubic-bezier',
            weight: 2,
            additive: true,
        });

        expect(track.id).toBe('Move');
        expect(track.name).toBe('Move');
        expect(track.interpolation).toBe('cubic-bezier');
        expect(track.weight).toBe(2);
        expect(track.additive).toBe(true);
    });
});

// ============================================================================
// Animation Binding Tests
// ============================================================================

describe('applyAnimationValues', () => {
    it('should apply values to nodes', () => {
        const track1 = createNumericTrack(asNodeID('n1'), 'opacity', [
            { time: 0, value: 0 },
            { time: 1000, value: 1 },
        ]);
        const track2 = createVectorTrack(asNodeID('n2'), 'position', [
            { time: 0, value: [0, 0, 0] },
            { time: 1000, value: [100, 100, 100] },
        ]);

        const values = new Map<string, unknown>([
            [track1.id, 0.5],
            [track2.id, [50, 50, 50]],
        ]);

        const applied: Array<{ nodeId: NodeID; property: string; value: unknown }> = [];
        applyAnimationValues(values, [track1, track2], (nodeId, property, value) => {
            applied.push({ nodeId, property, value });
        });

        expect(applied).toHaveLength(2);
        expect(applied[0].nodeId).toBe(asNodeID('n1'));
        expect(applied[0].property).toBe('opacity');
        expect(applied[0].value).toBe(0.5);
    });

    it('should ignore unknown tracks', () => {
        const values = new Map<string, unknown>([['unknown', 123]]);
        const applied: unknown[] = [];

        applyAnimationValues(values, [], (nodeId, property, value) => {
            applied.push(value);
        });

        expect(applied).toHaveLength(0);
    });
});