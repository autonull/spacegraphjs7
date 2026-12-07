import type * as THREE from 'three';

import type { SpaceGraph } from '../SpaceGraph';
import type { NodeSpec } from '../types';
import { DOMUtils } from '../utils/DOMUtils';
import { DOMNode } from './DOMNode';

interface BaseContentNodeConfig {
    tag?: keyof HTMLElementTagNameMap;
    defaultWidth: number;
    defaultHeight: number;
    defaultTheme?: 'dark' | 'light';
    materialParams?: THREE.MeshBasicMaterialParameters;
    className?: string;
    customStyles?: Partial<CSSStyleDeclaration>;
    createTitleBar?: boolean | string;
    updatePositionOnInit?: boolean;
}

export abstract class BaseContentNode extends DOMNode {
    static typeName: string = 'BaseContentNode';

    protected constructor(
        sg: SpaceGraph | undefined,
        spec: NodeSpec,
        config: BaseContentNodeConfig,
    ) {
        const {
            tag = 'div',
            defaultWidth,
            defaultHeight,
            defaultTheme = 'dark',
            materialParams,
            className,
            customStyles = {},
            createTitleBar: titleBarConfig,
            updatePositionOnInit,
        } = config;

        const w = (spec.data?.width as number) ?? defaultWidth;
        const h = (spec.data?.height as number) ?? defaultHeight;
        const requestedTheme = (spec.data?.theme as string) ?? defaultTheme;
        const theme = requestedTheme === 'light' || requestedTheme === 'vs' ? 'light' : 'dark';

        const el = DOMUtils.createElement(tag);
        super(sg, spec, el, w, h, materialParams);

        if (className) this.domElement.className = className;

        this.setupContainerStyles(w, h, theme as 'dark' | 'light', customStyles);

        if (titleBarConfig) {
            const title =
                typeof titleBarConfig === 'string' ? titleBarConfig : (spec.label ?? 'Untitled');
            const bar = this.createTitleBar(title, theme as 'dark' | 'light');
            this.domElement.appendChild(bar);
        }

        if (updatePositionOnInit) {
            this.syncSpecTransform();
        }
    }

    /** Copy a new label onto the node's title bar. */
    protected syncTitleLabel(updates: Partial<NodeSpec>): void {
        if (updates.label !== undefined && this.titleElement) {
            this.titleElement.textContent = updates.label;
        }
    }

    /** Apply a data-driven background colour when one was supplied. */
    protected syncDataColor(updates: Partial<NodeSpec>): void {
        if (updates.data?.color)
            this.domElement.style.backgroundColor = updates.data.color as string;
    }

    updateSpec(updates: Partial<NodeSpec>): this {
        super.updateSpec(updates);
        this.updateFromSpec(updates);
        return this;
    }

    protected updateFromSpec(_updates: Partial<NodeSpec>): void {}
}
