import type { SpaceGraphEvents } from '../types';
import { clamp01 } from '../utils/math';
import type { ZoomBand } from '../zoom/ZoomBands';
import { BaseSystemPlugin } from './BaseSystemPlugin';
import type { ZoomBandsPlugin } from './ZoomBandsPlugin';

export interface ZoomUIConfig {
    showHint: boolean;
    hintDuration: number;
    showLevelIndicator: boolean;
    levelIndicatorPosition: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
}

const DEFAULT_CONFIG: ZoomUIConfig = {
    showHint: true,
    hintDuration: 3000,
    showLevelIndicator: true,
    levelIndicatorPosition: 'top-right',
};

const POSITION_STYLES = {
    'top-right': { top: '16px', right: '16px', left: 'auto', bottom: 'auto' },
    'top-left': { top: '16px', left: '16px', right: 'auto', bottom: 'auto' },
    'bottom-right': { bottom: '16px', right: '16px', top: 'auto', left: 'auto' },
    'bottom-left': { bottom: '16px', left: '16px', top: 'auto', right: 'auto' },
} as const;

const PANEL_STYLES = {
    position: 'absolute',
    background: 'rgba(12, 14, 20, 0.82)',
    color: '#ffffff',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    zIndex: '10000',
    backdropFilter: 'blur(12px)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
} as const;

const SR_ONLY = {
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
} as const;

/**
 * ZoomUIPlugin — a compact zoom control for the canvas: step buttons, a live percentage with a
 * scrubbable position track (ticked at the zoom bands when a ZoomBandsPlugin is present), the
 * current band name, and a fit button. It dims to a quiet 78% at rest and
 * wakes on hover or focus, so the canvas keeps the attention. Both overlays live inside the
 * graph container (not `document.body`) so they clean up with the graph and never escape an
 * embedded host. `dispose()` releases the listeners and the hint timer.
 */
export class ZoomUIPlugin extends BaseSystemPlugin {
    readonly id = 'zoom-ui';
    readonly name = 'Zoom UI';

    private config: ZoomUIConfig;
    private levelIndicator: HTMLElement | null = null;
    private hintElement: HTMLElement | null = null;
    private hintTimer: ReturnType<typeof setTimeout> | null = null;
    private hintShownAt = 0;
    private bandLabel: HTMLElement | null = null;
    private liveRegion: HTMLElement | null = null;
    private percentLabel: HTMLElement | null = null;
    private positionFill: HTMLElement | null = null;
    private positionTrack: HTMLElement | null = null;
    private zoomInButton: HTMLButtonElement | null = null;
    private zoomOutButton: HTMLButtonElement | null = null;
    private scrubbing = false;

    constructor(config: Partial<ZoomUIConfig> = {}) {
        super();
        this.config = { ...DEFAULT_CONFIG, ...config };
    }

    protected onInit(): void {
        this.on('fractal:level-change', (e: SpaceGraphEvents['fractal:level-change']) => {
            this.updateLevelIndicator(e.label);
        });
        this.on('zoom:change', (e: SpaceGraphEvents['zoom:change']) => {
            this.updatePercent(e.zoom);
            // A reader who is already zooming no longer needs the hint; the opening fit does not count.
            if (this.hintElement && Date.now() - this.hintShownAt > 1200) this.dismissHint();
        });

        if (this.config.showLevelIndicator) this.createLevelIndicator();
        if (this.config.showHint) this.showHint();
        window.addEventListener('pointermove', this.#onScrubMove);
        window.addEventListener('pointerup', this.#onScrubUp);
    }

    dispose(): void {
        window.removeEventListener('pointermove', this.#onScrubMove);
        window.removeEventListener('pointerup', this.#onScrubUp);
        this.scrubbing = false;
        super.dispose();
        if (this.hintTimer) clearTimeout(this.hintTimer);
        this.hintTimer = null;
        this.levelIndicator?.remove();
        this.hintElement?.remove();
        this.levelIndicator = null;
        this.hintElement = null;
    }

    private createLevelIndicator(): void {
        const el = document.createElement('div');
        el.className = 'fractal-level-indicator';
        el.setAttribute('role', 'group');
        el.setAttribute('aria-label', 'Zoom controls');

        Object.assign(el.style, {
            ...PANEL_STYLES,
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            padding: '8px 10px',
            borderRadius: '12px',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.35)',
            opacity: '0.78',
            transition: this.#reducedMotion() ? undefined : 'opacity 0.2s ease',
            ...POSITION_STYLES[this.config.levelIndicatorPosition],
        });
        el.addEventListener('mouseenter', () => (el.style.opacity = '1'));
        el.addEventListener('mouseleave', () => (el.style.opacity = '0.78'));
        el.addEventListener('focusin', () => (el.style.opacity = '1'));
        el.addEventListener('focusout', () => (el.style.opacity = '0.78'));

        const controls = document.createElement('div');
        Object.assign(controls.style, {
            display: 'flex',
            alignItems: 'center',
            gap: '2px',
        });

        this.zoomOutButton = this.#controlButton('−', 'Zoom out', 'Zoom out (−)', () =>
            this.stepZoom(false),
        );
        this.zoomInButton = this.#controlButton('+', 'Zoom in', 'Zoom in (+)', () =>
            this.stepZoom(true),
        );
        const fitButton = this.#controlButton(
            'Fit',
            'Fit all nodes in view',
            'Fit all nodes in view (F)',
            () => {
                if (typeof this.sg.fitView === 'function') this.sg.fitView(200);
            },
        );
        fitButton.style.padding = '0 8px';
        fitButton.style.fontSize = '12px';

        this.percentLabel = document.createElement('span');
        this.percentLabel.className = 'zoom-percent';
        this.percentLabel.setAttribute('aria-hidden', 'true');
        Object.assign(this.percentLabel.style, {
            minWidth: '42px',
            textAlign: 'center',
            fontSize: '12px',
            fontVariantNumeric: 'tabular-nums',
            opacity: '0.85',
        });

        controls.append(this.zoomOutButton, this.percentLabel, this.zoomInButton, fitButton);

        this.bandLabel = document.createElement('span');
        this.bandLabel.className = 'zoom-band-label';
        this.bandLabel.dataset['zoomBand'] = '';
        this.bandLabel.textContent = 'Overview';
        Object.assign(this.bandLabel.style, {
            fontSize: '11px',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            opacity: '0.65',
        });

        // A scrubbable track: press and drag anywhere on it to scrub the zoom directly. The bar
        // inside carries the fill and, when the band plugin is present, a tick per band boundary.
        const track = document.createElement('div');
        track.className = 'zoom-position-track';
        track.setAttribute('role', 'slider');
        track.setAttribute('aria-label', 'Zoom level');
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', '100');
        track.tabIndex = 0;
        track.title = 'Drag to zoom · Arrow keys step';
        Object.assign(track.style, {
            position: 'relative',
            height: '14px',
            borderRadius: '7px',
            cursor: 'ew-resize',
            touchAction: 'none',
        });
        const bar = document.createElement('div');
        Object.assign(bar.style, {
            position: 'absolute',
            left: '0',
            right: '0',
            top: '50%',
            transform: 'translateY(-50%)',
            height: '4px',
            borderRadius: '2px',
            background: 'rgba(255, 255, 255, 0.12)',
            overflow: 'hidden',
        });
        this.positionFill = document.createElement('div');
        this.positionFill.className = 'zoom-position-fill';
        Object.assign(this.positionFill.style, {
            height: '100%',
            width: '0%',
            borderRadius: '2px',
            background: 'rgba(255, 255, 255, 0.9)',
        });
        bar.appendChild(this.positionFill);
        this.#bandTicks().forEach((band) => {
            const tick = document.createElement('div');
            tick.className = 'zoom-band-tick';
            tick.title = band.label ?? band.id;
            tick.setAttribute('aria-hidden', 'true');
            Object.assign(tick.style, {
                position: 'absolute',
                top: '0',
                bottom: '0',
                left: `${band.min * 100}%`,
                width: '1px',
                background: 'rgba(0, 0, 0, 0.45)',
            });
            bar.appendChild(tick);
        });
        track.appendChild(bar);
        track.addEventListener('pointerdown', (e) => {
            this.scrubbing = true;
            this.#scrubTo(e.clientX);
            e.preventDefault();
            e.stopPropagation();
        });
        track.addEventListener('keydown', (e) => this.#trackKeyDown(e));
        this.positionTrack = track;

        this.liveRegion = document.createElement('span');
        this.liveRegion.dataset['zoomLive'] = '';
        this.liveRegion.setAttribute('aria-live', 'polite');
        Object.assign(this.liveRegion.style, SR_ONLY);

        el.append(controls, this.bandLabel, track, this.liveRegion);
        this.levelIndicator = el;
        this.sg.container.appendChild(el);
        this.updatePercent(this.sg.zoom);
    }

    #controlButton(
        label: string,
        ariaLabel: string,
        title: string,
        onClick: () => void,
    ): HTMLButtonElement {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = label;
        btn.setAttribute('aria-label', ariaLabel);
        btn.title = title;
        Object.assign(btn.style, {
            minWidth: '32px',
            height: '32px',
            padding: '0 4px',
            border: 'none',
            borderRadius: '8px',
            background: 'transparent',
            color: '#ffffff',
            fontSize: '16px',
            fontWeight: '600',
            lineHeight: '1',
            cursor: 'pointer',
        });
        btn.addEventListener('mouseenter', () => {
            if (!btn.disabled) btn.style.background = 'rgba(255, 255, 255, 0.12)';
        });
        btn.addEventListener('mouseleave', () => (btn.style.background = 'transparent'));
        btn.addEventListener('click', onClick);
        return btn;
    }

    #onScrubMove = (e: PointerEvent) => {
        if (this.scrubbing) this.#scrubTo(e.clientX);
    };

    #onScrubUp = () => {
        this.scrubbing = false;
    };

    /** Scrub the zoom to a track x position, directly: dragging is not a step to glide. */
    #scrubTo(clientX: number): void {
        const track = this.positionTrack;
        if (!track || typeof this.sg.setZoom !== 'function') return;
        const rect = track.getBoundingClientRect();
        if (rect.width <= 0) return;
        this.sg.setZoom(clamp01((clientX - rect.left) / rect.width));
    }

    #trackKeyDown(e: KeyboardEvent): void {
        const step =
            e.key === 'ArrowRight' || e.key === 'ArrowUp'
                ? 0.05
                : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
                  ? -0.05
                  : e.key === 'PageUp'
                    ? 0.25
                    : e.key === 'PageDown'
                      ? -0.25
                      : e.key === 'Home'
                        ? Number.NEGATIVE_INFINITY
                        : e.key === 'End'
                          ? Number.POSITIVE_INFINITY
                          : undefined;
        if (step === undefined || typeof this.sg.setZoom !== 'function') return;
        e.preventDefault();
        e.stopPropagation();
        this.sg.setZoom(
            Number.isFinite(step) ? clamp01((this.sg.zoom || 0) + step) : step > 0 ? 1 : 0,
        );
    }

    /** The host's declared bands, when its ZoomBandsPlugin is registered; ticks need no plugin. */
    #bandTicks(): readonly ZoomBand[] {
        const plugin = this.sg.pluginManager?.get<ZoomBandsPlugin>('zoom-bands');
        return plugin?.bands.bands.slice(1) ?? [];
    }

    private stepZoom(isZoomIn: boolean): void {
        if (typeof this.sg.zoomBy === 'function') {
            this.sg.zoomBy(isZoomIn ? 1.3 : 1 / 1.3, 0.25);
            return;
        }
        if (typeof this.sg.setZoom === 'function' && Number.isFinite(this.sg.zoom)) {
            this.sg.setZoom(clamp01(this.sg.zoom + (isZoomIn ? 0.15 : -0.15)));
        }
    }

    private updatePercent(zoom: number): void {
        if (!Number.isFinite(zoom)) return;
        const value = clamp01(zoom);
        const percent = Math.round(value * 100);
        if (this.percentLabel) this.percentLabel.textContent = `${percent}%`;
        if (this.positionFill) this.positionFill.style.width = `${value * 100}%`;
        if (this.positionTrack) {
            this.positionTrack.setAttribute('aria-valuenow', String(percent));
            this.positionTrack.setAttribute('aria-valuetext', `${percent} percent`);
        }
        if (this.zoomOutButton) {
            this.zoomOutButton.disabled = value <= 0;
            this.zoomOutButton.style.opacity = this.zoomOutButton.disabled ? '0.35' : '1';
        }
        if (this.zoomInButton) {
            this.zoomInButton.disabled = value >= 1;
            this.zoomInButton.style.opacity = this.zoomInButton.disabled ? '0.35' : '1';
        }
        this.levelIndicator?.setAttribute(
            'aria-label',
            `Zoom controls. Current zoom ${percent} percent.`,
        );
    }

    private updateLevelIndicator(label: string | undefined): void {
        if (!label) return;
        if (this.bandLabel && this.bandLabel.textContent !== label) {
            this.bandLabel.textContent = label;
            if (this.liveRegion) this.liveRegion.textContent = `Zoom level ${label}`;
        }
    }

    #reducedMotion(): boolean {
        return (
            typeof matchMedia === 'function' &&
            matchMedia('(prefers-reduced-motion: reduce)').matches
        );
    }

    private dismissHint(): void {
        if (this.hintTimer) clearTimeout(this.hintTimer);
        this.hintTimer = null;
        const hint = this.hintElement;
        if (!hint) return;
        this.hintElement = null;
        if (this.#reducedMotion()) {
            hint.remove();
            return;
        }
        hint.style.opacity = '0';
        hint.style.transform = 'translateX(-50%) translateY(8px)';
        setTimeout(() => hint.remove(), 250);
    }

    private showHint(): void {
        this.hintElement?.remove();

        const el = document.createElement('div');
        el.className = 'fractal-zoom-hint';
        el.setAttribute('aria-hidden', 'true');
        el.title = 'Dismiss';
        Object.assign(el.style, {
            ...PANEL_STYLES,
            bottom: '30px',
            left: '50%',
            transform: this.#reducedMotion()
                ? 'translateX(-50%)'
                : 'translateX(-50%) translateY(8px)',
            padding: '10px 18px',
            borderRadius: '99px',
            fontSize: '13px',
            zIndex: '10001',
            opacity: '0',
            cursor: 'pointer',
            transition: this.#reducedMotion()
                ? undefined
                : 'opacity 0.25s ease, transform 0.25s ease',
        });
        el.textContent = 'Scroll, pinch, or press + / − to zoom · F fits the view';
        el.addEventListener('click', () => this.dismissHint());

        this.hintElement = el;
        this.hintShownAt = Date.now();
        this.sg.container.appendChild(el);

        // Next frame, so the fade-in transition has a starting state to leave.
        requestAnimationFrame(() => {
            el.style.opacity = '1';
            el.style.transform = 'translateX(-50%) translateY(0)';
        });

        this.hintTimer = setTimeout(() => this.dismissHint(), this.config.hintDuration);
    }
}
