// builder/edge.ts - Edge builder
import type { EdgeSpec } from '../types';
import { BaseBuilder } from './base';

export class EdgeBuilder extends BaseBuilder<EdgeSpec> {
    constructor(id: string, source: string, target: string, type = 'Edge') {
        super({ id, source, target, type });
    }

    label(label: string): this {
        this.mergeData({ label });
        return this;
    }

    thickness(thickness: number): this {
        this.mergeData({ thickness });
        return this;
    }

    /** Set dashed style (alias: dotted) */
    dashed(dashed = true): this {
        this.mergeData({ dashed });
        return this;
    }

    /** Set arrowhead (alias: noArrow, bothArrows) */
    arrowhead(arrowhead: boolean | 'source' | 'target' | 'both' = true): this {
        this.mergeData({ arrowhead });
        return this;
    }

    color(color: number | string): this {
        this.mergeData({ color });
        return this;
    }

    type(type: string): this {
        this.spec.type = type;
        return this;
    }

    dashScale(scale: number): this {
        this.mergeData({ dashScale: scale });
        return this;
    }

    gapSize(size: number): this {
        this.mergeData({ gapSize: size });
        return this;
    }

    arrowSize(size: number): this {
        this.mergeData({ arrowheadSize: size });
        return this;
    }
}
