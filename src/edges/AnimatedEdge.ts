import { Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import { ThreeDisposer } from '../utils';
import type { Node } from '../nodes/Node';
import type { SpaceGraph } from '../SpaceGraph';
import type { EdgeData, EdgeSpec } from '../types';
import { EdgeColors } from '../core/constants';
import { Edge } from './Edge';

export class AnimatedEdge extends Edge {
    static readonly typeName: string = 'AnimatedEdge';
    readonly particle: Mesh;
    private progress = 0;
    private speed = 0.01;
    private isReversed = false;

    constructor(sg: SpaceGraph | undefined, spec: EdgeSpec, source: Node, target: Node) {
        super(sg, spec, source, target);

        const data = spec.data as EdgeData & {
            speed?: number;
            reverse?: boolean;
            color?: number;
            particleSize?: number;
            particleColor?: number;
        };
        this.speed = data?.speed ?? 0.01;
        this.isReversed = data?.reverse ?? false;

        const material = this.object.material;
        material.color.setHex(data?.color ?? EdgeColors.PARTICLE_TRACK);
        material.transparent = true;
        material.opacity = 0.4;

        const particleGeom = new SphereGeometry(data?.particleSize ?? 3, 8, 8);
        const particleMat = new MeshBasicMaterial({
            color: data?.particleColor ?? 0x00ffcc,
        });

        this.particle = new Mesh(particleGeom, particleMat);
        this.object.add(this.particle);

        this.progress = this.isReversed ? 1 : 0;
    }

    protected applyEdgeData(data: EdgeData): void {
        const animated = data as EdgeData & {
            speed?: number;
            reverse?: boolean;
            particleColor?: number;
            particleSize?: number;
        };
        if (animated.speed !== undefined) this.speed = animated.speed;
        if (animated.reverse !== undefined) this.isReversed = animated.reverse;
        if (animated.particleColor)
            this.applyDataColor(
                animated.particleColor,
                this.particle.material as MeshBasicMaterial,
            );
        if (animated.particleSize) {
            const s = animated.particleSize / 3;
            this.particle.scale.set(s, s, s);
        }
    }

    update() {
        super.update();
        if (!this.particle) return;

        this.progress += this.isReversed ? -this.speed : this.speed;

        if (this.progress > 1) this.progress = 0;
        if (this.progress < 0) this.progress = 1;

        const { sourcePos, targetPos } = this.endpointPositions();

        // Particle is a child of the edge line, which is in world space
        this.particle.position.lerpVectors(sourcePos, targetPos, this.progress);
    }

    dispose(): void {
        this.object.remove(this.particle);
        ThreeDisposer.dispose(this.particle);
        super.dispose();
    }
}
