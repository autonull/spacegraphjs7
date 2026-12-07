import { groupBy } from './internal';
import type { TerminalLensTarget } from './console';
import type { TerminalController } from './mount';
import { terminalGrid, terminalLineSize } from './text';
import type { TerminalGrid } from './text';

import type { TerminalLine, TerminalOverlay, TerminalSlot, TerminalWindow } from './types';
import { transcriptLane } from '../layout/transcript';
import type { TranscriptLaneOptions } from '../layout/transcript';
import { clamp } from '../utils/math';

export type TerminalPlacement = {
    readonly id: string;
    readonly position: readonly [number, number, number];
    readonly octave: number;
    readonly size: readonly [number, number];
};

export type TerminalLayout = {
    readonly placements: ReadonlyMap<string, TerminalPlacement>;
    readonly spine: readonly string[];
};

/** One placement contract for every console builder: the lane uses text widths, a fixed-width host
 * uses an even column, and a tight-text host drops the gutter and opens a row gap. */
export type TerminalPlacementRule = TranscriptLaneOptions & {
    readonly width?: number;
    readonly rowGap?: number;
    readonly trimGutter?: boolean;
    readonly sizeOf?: (line: TerminalLine, octave: number) => readonly [number, number];
};

/** Place lines and their context; both `terminalSpec` and host projections consume this result. */
export const terminalPlace = (
    lines: readonly TerminalLine[],
    grid: TerminalGrid = terminalGrid(),
    rule: TerminalPlacementRule = {},
): TerminalLayout => {
    const ids = new Set(lines.map((line) => line.id));
    const parentOf = new Map(
        lines
            .filter((line) => line.parent && line.parent !== line.id && ids.has(line.parent))
            .map((line) => [line.id, line.parent!] as const),
    );
    const octaveOf = (line: TerminalLine): number => {
        if (line.octave !== undefined) return line.octave;
        const seen = new Set([line.id]);
        let parent = parentOf.get(line.id);
        let depth = 0;
        while (parent && !seen.has(parent)) {
            seen.add(parent);
            depth++;
            parent = parentOf.get(parent);
        }
        return -depth;
    };
    const sizeOf = (line: TerminalLine, octave: number): readonly [number, number] => {
        const explicit = rule.sizeOf?.(line, octave);
        if (explicit) return explicit;
        const measured = terminalLineSize(line.text, grid, octave);
        return [
            rule.width ?? measured[0],
            rule.trimGutter ? Math.max(grid.lineHeight, measured[1] - grid.gutter) : measured[1],
        ];
    };
    const octaves = new Map(lines.map((line) => [line.id, octaveOf(line)] as const));
    const sizes = new Map(
        lines.map((line) => [line.id, sizeOf(line, octaves.get(line.id)!)] as const),
    );
    const lane: TranscriptLaneOptions = {
        gutter: rule.gutter ?? grid.gutter,
        ...(rule.spineStep === undefined ? {} : { spineStep: rule.spineStep }),
        ...(rule.contextStep === undefined ? {} : { contextStep: rule.contextStep }),
    };
    const fixedWidth = rule.width;
    const solved =
        fixedWidth === undefined
            ? transcriptLane(
                  lines.map((line) => {
                      const [lineWidth, height] = sizes.get(line.id)!;
                      return {
                          id: line.id,
                          ...(line.parent !== undefined ? { parent: line.parent } : {}),
                          width: lineWidth,
                          height,
                      };
                  }),
                  lane,
              )
            : {
                  positions: new Map(
                      lines.map((line, index) => [
                          line.id,
                          {
                              x: fixedWidth / 2,
                              y: -index * (sizes.get(line.id)![1] + (rule.rowGap ?? 0)),
                              z: 0,
                          },
                      ]),
                  ),
                  octaves,
              };
    const spine = lines.filter((line) => !parentOf.has(line.id)).map((line) => line.id);
    const placements = new Map(
        lines.map((line) => {
            const point = solved.positions.get(line.id)!;
            return [
                line.id,
                {
                    id: line.id,
                    position: [point.x, point.y, point.z] as const,
                    octave: solved.octaves.get(line.id) ?? octaveOf(line),
                    size: sizes.get(line.id)!,
                },
            ] as const;
        }),
    );
    return { placements, spine };
};

/** Default contract: append-only spine with attached context in halving columns. */
export const terminalLayout = (
    lines: readonly TerminalLine[],
    grid: TerminalGrid = terminalGrid(),
    options: TranscriptLaneOptions = {},
): TerminalLayout => terminalPlace(lines, grid, options);

export type TerminalGap = { readonly after: string; readonly lines: number };

/** Every visible gap overlay opens a fixed number of line units after its anchor. */
export const terminalOverlayGaps = (
    overlays: readonly TerminalOverlay[],
    lineUnits = 2,
): readonly TerminalGap[] =>
    [
        ...groupBy(
            overlays.filter((overlay) => overlay.slot === 'gap'),
            (overlay) => overlay.lineID,
        ),
    ].map(([after, entries]) => ({ after, lines: entries.length * lineUnits }));

/** Gutter and margin overlays grouped by the line they annotate, in declaration order. */
export const terminalSlots = (
    overlays: readonly TerminalOverlay[],
    slot: Exclude<TerminalSlot, 'gap'>,
): ReadonlyMap<string, readonly TerminalOverlay[]> =>
    groupBy(
        overlays.filter((overlay) => overlay.slot === slot),
        (overlay) => overlay.lineID,
    );

/** Cumulative world-y shift per id: a gap opens after its anchor and moves only later lines. */
export const terminalGaps = (
    order: readonly string[],
    gaps: readonly TerminalGap[],
    lineHeight: number,
): ReadonlyMap<string, number> => {
    const byAfter = new Map(gaps.map((gap) => [gap.after, gap.lines]));
    const offsets = new Map<string, number>();
    let offset = 0;
    order.forEach((id) => {
        offsets.set(id, offset);
        offset -= Math.max(0, byAfter.get(id) ?? 0) * lineHeight;
    });
    return offsets;
};

export type TerminalWindowConfig = {
    readonly size?: number;
    readonly margin?: number;
    readonly hysteresis?: number;
};

/** Slide a window only when the focus leaves its stable core; prefetch `margin` rows on each side. */
export const terminalWindow = (
    ids: readonly string[],
    focusID: string,
    config: TerminalWindowConfig = {},
    previous?: TerminalWindow,
): TerminalWindow => {
    if (!ids.length) return { start: '', end: '' };
    const size = Math.max(1, config.size ?? 40);
    const margin = Math.max(0, config.margin ?? 8);
    const hysteresis = Math.max(0, config.hysteresis ?? 4);
    const index = ids.indexOf(focusID);
    const cursor = index < 0 ? 0 : index;
    const previousStart = previous ? ids.indexOf(previous.start) : -1;
    const previousEnd = previous ? ids.indexOf(previous.end) : -1;
    const stable =
        previousStart >= 0 &&
        previousEnd >= previousStart &&
        cursor >= previousStart + hysteresis &&
        cursor <= previousEnd - hysteresis;
    const first = clamp(stable ? previousStart : cursor - Math.floor(size / 2), 0, ids.length - 1);
    const lo = clamp(first - margin, 0, ids.length - 1);
    const hi = clamp(first + size - 1 + margin, 0, ids.length - 1);
    return { start: ids[lo]!, end: ids[hi]! };
};

export type TerminalLineDiff = {
    readonly added: readonly string[];
    readonly removed: readonly string[];
    readonly changed: readonly string[];
};

/** Compare two projections of one kernel without inventing or dropping committed ids. */
export const terminalDiff = (
    left: readonly TerminalLine[],
    right: readonly TerminalLine[],
): TerminalLineDiff => {
    const byID = new Map(left.map((line) => [line.id, line] as const));
    const nextIDs = new Set(right.map((line) => line.id));
    return {
        added: right.filter((line) => !byID.has(line.id)).map((line) => line.id),
        removed: left.filter((line) => !nextIDs.has(line.id)).map((line) => line.id),
        changed: right
            .filter((line) => byID.has(line.id) && byID.get(line.id)!.text !== line.text)
            .map((line) => line.id),
    };
};

/** Copy selection and followed tail from the first controller that has them to its peers. */
export const terminalLink = (controllers: readonly TerminalController[]): { sync(): void } => ({
    sync: () => {
        const leader = controllers.find(
            (controller) => controller.selection() || controller.tail(),
        );
        if (!leader) return;
        const range = leader.selection();
        const tail = leader.tail();
        controllers.forEach((controller) => {
            if (controller === leader) return;
            controller.select(range);
            if (tail) controller.focusLine(tail);
        });
    },
});

/** Lines committed at or before `asOf`; undated lines always remain visible. */
export const terminalVisibleAt = (
    lines: readonly TerminalLine[],
    asOf: number | undefined,
): readonly TerminalLine[] =>
    asOf === undefined ? lines : lines.filter((line) => line.at === undefined || line.at <= asOf);

export type TerminalChapter = {
    readonly id: string;
    readonly label: string;
    readonly startID: string;
    readonly endID: string;
    readonly turn?: number;
    readonly at?: number;
};

/** Consecutive lines sharing a turn form one chapter; ids and offsets stay addressable. */
export const terminalChapters = (lines: readonly TerminalLine[]): readonly TerminalChapter[] => {
    const groups: { readonly turn?: number; readonly lines: TerminalLine[] }[] = [];
    lines.forEach((line, index) => {
        const last = groups.at(-1);
        const startsChapter =
            !last ||
            (line.turn !== undefined
                ? last.turn !== line.turn
                : last.turn !== undefined || (line.role === 'user' && index > 0));
        if (!last || startsChapter)
            groups.push({
                ...(line.turn !== undefined ? { turn: line.turn } : {}),
                lines: [line],
            });
        else last.lines.push(line);
    });
    return groups.map((group, index) => {
        const first = group.lines[0]!;
        return {
            id: `chapter-${index + 1}`,
            label:
                group.turn === undefined
                    ? group.lines.some((entry) => entry.role === 'user')
                        ? `Turn ${index + 1}`
                        : `Lines ${index + 1}`
                    : `Turn ${group.turn}`,
            startID: first.id,
            endID: group.lines.at(-1)!.id,
            ...(group.turn !== undefined ? { turn: group.turn } : {}),
            ...(group.lines.find((line) => line.at !== undefined)?.at !== undefined
                ? { at: group.lines.find((line) => line.at !== undefined)!.at }
                : {}),
        };
    });
};

/** Chapters become shareable window lens targets, never a second scope store. */
export const terminalChapterTargets = (
    chapters: readonly TerminalChapter[],
): readonly TerminalLensTarget[] =>
    chapters.map((chapter) => ({
        kind: 'window',
        window: { start: chapter.startID, end: chapter.endID },
    }));

/** Progressive prefixes for replay-as-typing; each step keeps the same committed ids. */
export const terminalReplaySteps = (
    lines: readonly TerminalLine[],
): readonly (readonly TerminalLine[])[] => lines.map((_, index) => lines.slice(0, index + 1));

export type TerminalReplayOptions = {
    readonly intervalMs?: number;
    readonly reducedMotion?: boolean;
    readonly onStep?: (step: number, total: number) => void;
};

export type TerminalReplayHandle = {
    cancel(): void;
    finished(): Promise<void>;
};

/** Reveals replay prefixes in order; reduced motion jumps straight to the final prefix. */
export const playTerminalReplay = (
    steps: readonly (readonly TerminalLine[])[],
    render: (lines: readonly TerminalLine[]) => void,
    options: TerminalReplayOptions = {},
): TerminalReplayHandle => {
    let index = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    let complete!: () => void;
    const finished = new Promise<void>((resolve) => {
        complete = resolve;
    });
    const stop = (): void => {
        cancelled = true;
        if (timer !== undefined) clearTimeout(timer);
        complete();
    };
    const advance = (): void => {
        if (cancelled) return;
        render(steps[index] ?? []);
        options.onStep?.(index + 1, steps.length);
        index += 1;
        if (index >= steps.length) {
            complete();
            return;
        }
        timer = setTimeout(advance, Math.max(0, options.intervalMs ?? 90));
    };
    if (options.reducedMotion) {
        render(steps.at(-1) ?? []);
        options.onStep?.(steps.length, steps.length);
        complete();
    } else advance();
    return { cancel: stop, finished: () => finished };
};
