import { el, storeJson, storedJson } from '@spacegraphjs/renderer';
import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { MinimapPlugin } from 'spacegraphjs/plugins/MinimapPlugin';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import { mountClock } from './clock';
import type { Find } from './find';
import type { Focus } from './focus';
import type { FramesHandle } from './frames';
import { initialDefs } from './initial-defs';
import { mountNotes, type NotesController } from './notes';
import type { Terms } from './terms';
import { LIGHT_SCHEME, THEME } from './theme';
import { setPressed } from './util';

/**
 * Boot: mount the renderer and its minimap, mount notes, probe the PTY host,
 * adopt the boot definitions, create the space and wire its screens, then run
 * the clock. The host passes the live surfaces it created; boot is a command,
 * not a new public seam. The window API is installed by main once this resolves.
 */

const MINIMAP_KEY = 'zoom-terminal:minimap-v1';

export type BootHost = {
    readonly renderer: SpaceGraphRenderer;
    readonly stage: HTMLElement;
    readonly terms: Terms;
    readonly focus: Pick<Focus, 'wireScreen' | 'markOutput'>;
    readonly find: Pick<Find, 'refreshIfActive'>;
    readonly frames: () => FramesHandle | undefined;
    readonly space: () => TerminalTuiSpaceController | undefined;
    readonly program?: string;
    readonly args?: readonly string[];
    readonly modeParam: string | null;
    projectWorld(point: readonly [number, number, number]): { x: number; y: number } | undefined;
    worldAt(clientX: number, clientY: number): { x: number; y: number } | undefined;
    pxPerUnit(): { readonly sx: number; readonly sy: number } | undefined;
    createSpace(): void;
    reproject(): void;
    paintOverlays(): void;
    paintMode(): void;
    fitAll(duration?: number): void;
    status(text: string): void;
    /** Set the host's notes controller before the space is created. */
    setNotes(notes: NotesController): void;
};

const mountMinimap = async (renderer: SpaceGraphRenderer): Promise<void> => {
    const sg = renderer.getSpaceGraph();
    if (!sg) return;
    // Off unless the header `map` opted in before (it also spends a second
    // scene pass per throttled tick whenever it is on).
    const enabled = storedJson(MINIMAP_KEY) === true;
    const minimap = new MinimapPlugin({
        position: 'bottom-right',
        size: 150,
        margin: 12,
        zoom: 600,
        alpha: 0.92,
        enabled,
        // Theme canvas colour, so the card thumbnails read against it.
        bgColor: LIGHT_SCHEME ? 0xeceff3 : 0x0e1013,
    });
    await sg.pluginManager.use(minimap);
    const toggle = el<HTMLButtonElement>('minimap-toggle');
    setPressed(toggle, enabled);
    toggle.addEventListener('click', () => {
        const on = !minimap.settings.enabled;
        minimap.setEnabled(on);
        setPressed(toggle, on);
        storeJson(MINIMAP_KEY, on);
    });
};

export const mountBoot = async (host: BootHost): Promise<NotesController> => {
    const { renderer, terms } = host;
    await renderer.mount(host.stage, { theme: THEME, projection: '2d', a11yMirror: true });
    await mountMinimap(renderer);

    const notes = mountNotes({
        stage: host.stage,
        projectWorld: host.projectWorld,
        worldAt: host.worldAt,
        pxPerUnit: host.pxPerUnit,
        onChange: () => {
            host.reproject();
            host.frames()?.syncChrome();
            host.paintOverlays();
        },
        status: host.status,
    });
    host.setNotes(notes);

    // PTY-first unless ?mode=sim: probe the host, fall back per terminal.
    await terms.probePty(host.modeParam !== 'sim');
    terms.adoptInitial(
        initialDefs({ makeDef: terms.makeDef, program: host.program, args: host.args }),
    );
    await terms.awaitInitialReady();
    host.paintMode();
    host.createSpace();
    host.reproject();
    for (const def of terms.defs) host.focus.wireScreen(def);
    host.status(
        terms.mode() === 'pty'
            ? 'real shells via pty host — click a terminal to type'
            : 'pty host offline — simulated shells',
    );

    // Affordance outlines are backend-drawn from declared affordances
    // (matrices select, frames move/resize/activate areas, notes select);
    // backdrop/row nodes declare nothing and stay unframed.
    renderer.on('viewportChange', () => host.paintOverlays());
    host.frames()?.syncChrome();
    host.fitAll(0);
    host.status('camera free — click a terminal to type · hover a head/corner for grips');

    requestAnimationFrame(() => host.paintOverlays());

    mountClock({
        terms,
        space: host.space,
        find: host.find,
        frames: host.frames,
        markOutput: host.focus.markOutput,
        repaint: host.paintOverlays,
        status: host.status,
    });
    return notes;
};
