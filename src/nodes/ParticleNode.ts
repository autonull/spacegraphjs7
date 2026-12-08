import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    Group,
    Points,
    PointsMaterial,
    type Object3D,
} from 'three';

import type { SpaceGraph } from '../SpaceGraph';
import type { NodeSpec, ParticleNodeData } from '../types';
import { seededRandom } from '../utils/math';
import { Node } from './Node';

/**
 * A cloud of points drifting through a bounded volume. Positions are a pure function of
 * (seed, time): `setTime(t)` repositions every particle deterministically, so hosts drive
 * the motion (rAF loop, scrubbing, recording) without the node owning a clock. Particle
 * count is fixed at construction; color/size/opacity/spread/speed update live via spec.
 */
export class ParticleNode extends Node {
    static readonly typeName: string = 'ParticleNode';
    readonly _object = new Group();
    readonly particleCount: number;
    private readonly points: Points;
    private readonly origins: Float32Array;
    private readonly directions: Float32Array;
    private readonly speeds: Float32Array;
    private spread: number;
    private speed: number;

    constructor(sg: SpaceGraph | undefined, spec: NodeSpec) {
        super(sg, spec);
        const data = spec.data as ParticleNodeData | undefined;
        this.particleCount = Math.max(1, Math.round(data?.count ?? 200));
        this.spread = data?.spread ?? 100;
        this.speed = data?.speed ?? 10;
        const seed = data?.seed ?? 1;

        const rng = seededRandom(seed);
        this.origins = new Float32Array(this.particleCount * 3);
        this.directions = new Float32Array(this.particleCount * 3);
        this.speeds = new Float32Array(this.particleCount);
        for (let i = 0; i < this.particleCount; i++) {
            this.origins.set([rng(), rng(), rng()], i * 3);
            const dir = [rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1];
            const len = Math.hypot(...dir) || 1;
            this.directions.set(dir.map((v) => v / len), i * 3);
            this.speeds[i] = 0.4 + rng() * 0.6;
        }

        const geometry = new BufferGeometry();
        geometry.setAttribute(
            'position',
            new BufferAttribute(new Float32Array(this.particleCount * 3), 3),
        );
        const material = new PointsMaterial({
            color: data?.color ?? 0x88ccff,
            size: data?.size ?? 2,
            transparent: true,
            opacity: data?.opacity ?? 0.8,
            depthWrite: false,
            blending: AdditiveBlending,
        });
        this.points = new Points(geometry, material);
        this._object.add(this.points);
        this.syncSpecTransform();
        this.setTime(0);
    }

    get object(): Object3D {
        return this._object;
    }

    /** One particle's position at time `t`: origin plus wrapped drift inside the volume. */
    positionAt(index: number, t: number): [number, number, number] {
        const half = this.spread / 2;
        const span = this.spread;
        const at = (axis: number): number => {
            const base = this.origins[index * 3 + axis]! * span - half;
            const drift = this.directions[index * 3 + axis]! * this.speeds[index]! * this.speed * t;
            const wrapped = (((base + drift + half) % span) + span) % span;
            return wrapped - half;
        };
        return [at(0), at(1), at(2)];
    }

    /** Reposition every particle for time `t` (seconds). Pure in (seed, t). */
    setTime(t: number): this {
        const attribute = this.points.geometry.getAttribute('position') as BufferAttribute;
        const values = attribute.array as Float32Array;
        for (let i = 0; i < this.particleCount; i++) {
            const [x, y, z] = this.positionAt(i, t);
            values.set([x, y, z], i * 3);
        }
        attribute.needsUpdate = true;
        return this;
    }

    protected applyNodeSpec(updates: Partial<NodeSpec>): void {
        if (!updates.data) return;
        const data = updates.data as ParticleNodeData;
        const material = this.points.material as PointsMaterial;
        if (data.color !== undefined) material.color.setHex(data.color);
        if (data.size !== undefined) material.size = data.size;
        if (data.opacity !== undefined) material.opacity = data.opacity;
        if (data.spread !== undefined) this.spread = data.spread;
        if (data.speed !== undefined) this.speed = data.speed;
    }
}
