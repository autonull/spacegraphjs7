import type { Node } from '../../nodes/Node';
import type { SpaceGraphEvents } from '../../types';
import { worldToClient } from '../../utils/projection';
import { BaseSystemPlugin } from '../BaseSystemPlugin';

export interface HoverAction {
    icon: string;
    label: string;
    action: string;
}

export interface HoverMetaWidgetOptions {
    enabled?: boolean;
    hideDelay?: number;
    fadeDelay?: number;
    fadeDuration?: number;
    showBorder?: boolean;
    borderStyle?: string;
    borderRadius?: string;
    defaultActions?: HoverAction[];
}

const DEFAULT_ACTIONS: HoverAction[] = [
    { icon: '⤢', label: 'Focus', action: 'focus' },
    { icon: '✕', label: 'Delete', action: 'delete' },
];

/** Border tint per declared affordance (`node.data.affordances[0]`). */
export const AFFORDANCE_COLORS: Readonly<Record<string, string>> = {
    select: '#5b8cff',
    zoom: '#a678ff',
    move: '#e8a33d',
    resize: '#2fbf8f',
    activate: '#e35d7a',
};

type OverlayEntry = {
    overlay: HTMLElement;
    buttons: HTMLElement;
    hideTimeout: ReturnType<typeof setTimeout> | null;
    fadeTimeout: ReturnType<typeof setTimeout> | null;
    hideDoneTimeout: ReturnType<typeof setTimeout> | null;
    visible: boolean;
};

/**
 * Hover affordance overlays, pooled per pointer: each active pointer
 * (mouse, pen, every touch finger) owns its frame, so simultaneous
 * cursors highlight different nodes at once instead of stealing one
 * shared overlay. A node's first declared affordance
 * (`node.data.affordances`) tints its frame border. Legacy single-pointer
 * hosts see the same behavior on pointerId 0.
 */
export class HoverMetaWidget extends BaseSystemPlugin {
    readonly id = 'hover-meta-widget';
    readonly name = 'Hover Meta Widget';

    opts: Required<HoverMetaWidgetOptions>;
    private entries = new Map<number, OverlayEntry>();

    constructor(options: HoverMetaWidgetOptions = {}) {
        super();
        this.opts = {
            enabled: options.enabled ?? true,
            hideDelay: options.hideDelay ?? 400,
            fadeDelay: options.fadeDelay ?? 3500,
            fadeDuration: options.fadeDuration ?? 700,
            showBorder: options.showBorder ?? true,
            borderStyle: options.borderStyle ?? '2px dashed rgba(139, 92, 246, 0.75)',
            borderRadius: options.borderRadius ?? '10px',
            defaultActions: options.defaultActions ?? DEFAULT_ACTIONS,
        };
    }

    private createEntry(pointerId: number): OverlayEntry {
        const overlay = document.createElement('div');
        Object.assign(overlay.style, {
            position: 'fixed',
            pointerEvents: 'auto',
            zIndex: '10000',
            display: 'none',
            background: 'rgba(15, 23, 42, 0.95)',
            backdropFilter: 'blur(10px)',
            padding: '8px',
            gap: '4px',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            transition: `opacity ${this.opts.fadeDuration}ms ease`,
            opacity: '1',
            border: this.opts.showBorder ? this.opts.borderStyle : 'none',
            borderRadius: this.opts.borderRadius,
        });
        const buttons = document.createElement('div');
        Object.assign(buttons.style, { display: 'flex', gap: '4px' });
        overlay.appendChild(buttons);
        document.body.appendChild(overlay);

        const entry: OverlayEntry = {
            overlay,
            buttons,
            hideTimeout: null,
            fadeTimeout: null,
            hideDoneTimeout: null,
            visible: false,
        };
        this.entries.set(pointerId, entry);

        overlay.addEventListener('mouseenter', () => {
            if (entry.hideTimeout) {
                clearTimeout(entry.hideTimeout);
                entry.hideTimeout = null;
            }
        });
        overlay.addEventListener('mouseleave', () => {
            this.scheduleHide(entry);
        });
        return entry;
    }

    private entryFor(pointerId: number): OverlayEntry {
        return this.entries.get(pointerId) ?? this.createEntry(pointerId);
    }

    protected onInit(): void {
        this.on(
            'node:pointerenter',
            ({ node, pointerId }: SpaceGraphEvents['node:pointerenter']) => {
                if (!this.opts.enabled) return;
                const nodeData = node.data as Record<string, unknown>;
                if (nodeData?.metaWidget === false) return;
                this.showForNode(node, pointerId);
            },
        );

        this.on('node:pointerleave', ({ pointerId }: SpaceGraphEvents['node:pointerleave']) => {
            const entry = this.entries.get(pointerId);
            if (entry) this.scheduleHide(entry);
        });
    }

    dispose(): void {
        super.dispose();
        for (const entry of this.entries.values()) {
            if (entry.hideTimeout) clearTimeout(entry.hideTimeout);
            if (entry.fadeTimeout) clearTimeout(entry.fadeTimeout);
            if (entry.hideDoneTimeout) clearTimeout(entry.hideDoneTimeout);
            entry.overlay.remove();
        }
        this.entries.clear();
    }

    private showForNode(node: Node, pointerId: number): void {
        const entry = this.entryFor(pointerId);
        if (entry.hideTimeout) {
            clearTimeout(entry.hideTimeout);
            entry.hideTimeout = null;
        }
        if (entry.hideDoneTimeout) {
            clearTimeout(entry.hideDoneTimeout);
            entry.hideDoneTimeout = null;
        }

        const affordances = (node.data as Record<string, unknown> | undefined)?.affordances;
        const first = Array.isArray(affordances) ? affordances[0] : undefined;
        const tint = typeof first === 'string' ? AFFORDANCE_COLORS[first] : undefined;
        entry.overlay.style.borderColor = tint ?? '';

        this.buildButtons(entry, node);
        this.positionOverlay(entry, node);

        if (!entry.visible) {
            entry.overlay.style.display = 'flex';
            entry.overlay.style.opacity = '1';
            entry.visible = true;
        }

        this.startFadeTimer(entry);
    }

    private buildButtons(entry: OverlayEntry, node: Node): void {
        entry.buttons.innerHTML = '';
        const nodeData = node.data as Record<string, unknown>;
        const actions: HoverAction[] =
            (nodeData?.hoverActions as HoverAction[]) ?? this.opts.defaultActions;

        for (const action of actions) {
            const btn = document.createElement('button');
            btn.title = action.label;
            Object.assign(btn.style, {
                background: 'rgba(255, 255, 255, 0.1)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                color: '#fff',
                borderRadius: '6px',
                padding: '6px 10px',
                cursor: 'pointer',
                fontSize: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                transition: 'background 0.15s',
            });
            btn.innerHTML = `<span>${action.icon}</span><span style="font-size:11px">${action.label}</span>`;
            btn.addEventListener('mouseenter', () => {
                btn.style.background = 'rgba(139, 92, 246, 0.4)';
            });
            btn.addEventListener('mouseleave', () => {
                btn.style.background = 'rgba(255, 255, 255, 0.1)';
            });
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.sg.events.emit('node:metaaction', { node, action: action.action });
                this.hide(entry);
            });
            entry.buttons.appendChild(btn);
        }
    }

    private positionOverlay(entry: OverlayEntry, node: Node): void {
        const screen = worldToClient(
            node.position,
            this.sg.renderer.camera,
            this.sg.renderer.renderer.domElement,
        );

        entry.overlay.style.left = `${screen.x - entry.overlay.offsetWidth / 2}px`;
        entry.overlay.style.top = `${screen.y + 50}px`;
    }

    private scheduleHide(entry: OverlayEntry): void {
        if (entry.hideTimeout) clearTimeout(entry.hideTimeout);
        entry.hideTimeout = setTimeout(() => this.hide(entry), this.opts.hideDelay);
    }

    private hide(entry: OverlayEntry): void {
        if (entry.fadeTimeout) clearTimeout(entry.fadeTimeout);
        entry.overlay.style.opacity = '0';
        if (entry.hideDoneTimeout) clearTimeout(entry.hideDoneTimeout);
        entry.hideDoneTimeout = setTimeout(() => {
            entry.overlay.style.display = 'none';
            entry.visible = false;
        }, this.opts.fadeDuration);
    }

    private startFadeTimer(entry: OverlayEntry): void {
        if (entry.fadeTimeout) clearTimeout(entry.fadeTimeout);
        if (this.opts.fadeDelay > 0) {
            entry.fadeTimeout = setTimeout(() => {
                if (entry.visible) {
                    entry.overlay.style.opacity = '0.3';
                }
            }, this.opts.fadeDelay);
        }
    }
}
