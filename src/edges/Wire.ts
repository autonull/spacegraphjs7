// SpaceGraphJS - Wire
// Typed data connection between PortNodes with activity tracking

import type { Node } from '../nodes/Node';
import type { PortNode } from '../nodes/PortNode';
import type { SpaceGraph } from '../SpaceGraph';
import type { EdgeSpec } from '../types';
import { Edge } from './Edge';
export class Wire<T = unknown> extends Edge {
    static readonly typeName: string = 'Wire';
    readonly sourcePort: PortNode<T>;
    readonly targetPort: PortNode<T>;

    /** Port-to-port wiring (`new Wire(sourcePort, targetPort)`); the spec is synthesized. */
    constructor(source: PortNode<T>, target: PortNode<T>);
    /** Registry construction from a spec (`type: 'Wire'`), as every other edge type accepts. */
    constructor(sg: SpaceGraph | undefined, spec: EdgeSpec, source: Node, target: Node);
    constructor(a: unknown, b: unknown, c?: Node, d?: Node) {
        if (c !== undefined && d !== undefined) {
            super(a as SpaceGraph | undefined, b as EdgeSpec, c, d);
            this.sourcePort = c as PortNode<T>;
            this.targetPort = d as PortNode<T>;
            return;
        }
        const source = a as PortNode<T>;
        const target = b as PortNode<T>;
        const spec: EdgeSpec = {
            id: `wire:${source.id}->${target.id}`,
            type: 'Edge',
            source: source.id,
            target: target.id,
            data: { color: 0x44aaff, thickness: 2 },
        };
        super(spec, source, target);
        this.sourcePort = source;
        this.targetPort = target;
    }

    send(data: T): boolean {
        const handler = this.targetPort.getReceiveHandler();
        if (handler) {
            handler(this, data);
            this.pulse(1.0);
            return true;
        }
        return false;
    }

    getActivity(now: number, window = 2000): number {
        return 1 / (1 + (now - this.lastActivityTime) / window);
    }

    dispose(): void {
        this.sourcePort.disconnect(this);
        super.dispose();
    }
}
