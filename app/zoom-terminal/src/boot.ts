import { el, parseJson, storeJson, storedJson } from '@spacegraphjs/renderer';
import type { SpaceGraphRenderer } from '@spacegraphjs/spacegraph-renderer';
import { MinimapPlugin } from 'spacegraphjs/plugins/MinimapPlugin';
import type { TerminalTuiSpaceController } from 'spacegraphjs/terminal';
import { mountClock } from './clock';
import type { Find } from './find';
import type { Focus } from './focus';
import type { FramesHandle } from './frames';
import { initialDefs } from './initial-defs';
import { mountNotes, type NotesController } from './notes';
import { viewAt, type View } from './permalink';
import type { Terms } from './terms';
import { minimapBackground, onThemeChange, THEME } from './theme';
import { setPressed, type Rect } from './util';
import { wall } from './workspace';

/**
 * Boot: mount the renderer and its minimap, mount notes, probe the PTY host,
 * adopt the boot definitions, create the space and wire its screens, then run
 * the clock. The host passes the live surfaces it created; boot is a command,
 * not a new public seam. The window API is installed by main once this resolves.
 */

const MINIMAP_KEY = 'zoom-terminal:minimap';

type BootHost = {
    readonly renderer: SpaceGraphRenderer;
    readonly stage: HTMLElement;
    readonly terms: Terms;
    readonly focus: Pick<Focus, 'wireScreen' | 'markOutput'>;
    readonly find: Pick<Find, 'refreshIfActive'>;
    readonly frames: () => FramesHandle | undefined;
    readonly space: () => TerminalTuiSpaceController | undefined;
    projectWorld(point: readonly [number, number, number]): { x: number; y: number } | undefined;
    worldAt(clientX: number, clientY: number): { x: number; y: number } | undefined;
    pxPerUnit(): { readonly sx: number; readonly sy: number } | undefined;
    /** The window under a world point (a note's anchor target). */
    defAt(point: { readonly x: number; readonly y: number }): string | undefined;
    /** A window's world rect, to keep anchored notes in step. */
    rectOf(key: string): Rect | undefined;
    /** Send a line to a window's session. */
    send(key: string, text: string): void;
    /** Unread window centres for the minimap markers. */
    unreadMarkers(): readonly { readonly x: number; readonly y: number }[];
    createSpace(): void;
    reproject(): void;
    paintOverlays(): void;
    paintMode(): void;
    fitAll(duration?: number): void;
    status(text: string): void;
    /** Set the host's notes controller before the space is created. */
    setNotes(notes: NotesController): void;
    /** A note layout change: persist it and record its history entry. */
    onNoteLayout(): void;
    /** Replay a permalink's camera and card instead of the saved camera. */
    applyView(view: View): void;
};

const mountMinimap = async (
    renderer: SpaceGraphRenderer,
    markers: () => readonly { readonly x: number; readonly y: number }[],
): Promise<void> => {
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
        bgColor: minimapBackground(),
        // Unread windows ride the same thumbnail pass as the overview.
        markers: () => markers().map((centre) => ({ ...centre, color: THEME.accent })),
    });
    await sg.pluginManager.use(minimap);
    // A live theme swap repaints the backdrop; the markers read THEME live.
    onThemeChange(() => minimap.setBackground(minimapBackground()));
    const toggle = el<HTMLButtonElement>('minimap-toggle');
    setPressed(toggle, enabled);
    toggle.addEventListener('click', () => {
        const on = !minimap.settings.enabled;
        minimap.setEnabled(on);
        setPressed(toggle, on);
        storeJson(MINIMAP_KEY, on);
    });
};

/** Boot inputs from the URL: `?mode`, `?program` and `?args` (a JSON string array). */
const bootParams = () => {
    const params = new URLSearchParams(location.search);
    const args = parseJson(params.get('args'));
    return {
        mode: params.get('mode'),
        program: params.get('program') ?? undefined,
        // `?args=["-u"]` — a JSON array, so arguments may contain spaces.
        args:
            Array.isArray(args) && args.every((arg) => typeof arg === 'string')
                ? (args as string[])
                : undefined,
    };
};

export const mountBoot = async (host: BootHost): Promise<NotesController> => {
    const { renderer, terms } = host;
    const { mode, program, args } = bootParams();
    await renderer.mount(host.stage, { theme: THEME, projection: '2d', a11yMirror: true });
    await mountMinimap(renderer, host.unreadMarkers);

    const notes = mountNotes({
        stage: host.stage,
        // The notes live in the workspace document: one save writes the layer.
        store: { load: () => wall.notes(), save: (value) => wall.setNotes(value) },
        projectWorld: host.projectWorld,
        worldAt: host.worldAt,
        pxPerUnit: host.pxPerUnit,
        defAt: host.defAt,
        rectOf: host.rectOf,
        send: host.send,
        onChange: () => {
            host.reproject();
            host.frames()?.syncChrome();
            host.paintOverlays();
        },
        status: host.status,
        onLayout: host.onNoteLayout,
    });
    host.setNotes(notes);

    // The URL picks the session kind; a plain URL always asks for the real
    // shell. A host that does not answer leaves its windows reporting a
    // disconnected transport, never a silent simulated substitute.
    const sim = mode === 'sim';
    terms.useMode(sim ? 'sim' : 'pty');
    const online = sim ? false : await terms.probePty();
    terms.adoptInitial(initialDefs({ makeDef: terms.makeDef, program, args }));
    host.paintMode();
    host.createSpace();
    host.reproject();
    for (const def of terms.defs) host.focus.wireScreen(def);

    // Affordance outlines are backend-drawn from declared affordances
    // (matrices select, frames move/resize/activate areas, notes select);
    // backdrop/row nodes declare nothing and stay unframed.
    renderer.on('viewportChange', () => host.paintOverlays());
    host.frames()?.syncChrome();
    // The fit anchors the zoom range, so a saved camera restores on the
    // same frame it was saved with; a first run keeps the fit.
    host.fitAll(0);
    const camera = wall.camera();
    if (camera) renderer.flyToViewport(camera, { duration: 0 });
    // A permalink replays its view; the saved camera waits for a plain load.
    const view = viewAt(location.search);
    if (view) host.applyView(view);
    // Remember the camera only once the boot view settled: the default a
    // mount emits before the fit must not read as a saved camera later.
    renderer.on('viewportChange', (viewport) => wall.rememberCamera(viewport));
    // One status line: the camera hint must not overwrite the transport report.
    const transport = sim
        ? 'simulated shells (?mode=sim)'
        : online
          ? 'real shells via pty host'
          : 'pty host not answering — windows report a disconnected session';
    host.status(`${transport} — click a terminal to type · hover a head/corner for grips`);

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
