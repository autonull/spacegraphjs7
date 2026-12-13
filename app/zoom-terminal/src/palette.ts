import type { NotesController } from './notes';
import type { Command } from './commands';
import type { TermDef } from './layout';

/**
 * The one command palette: `>` commands, `@` windows, `#` notes and `?`
 * text in all windows, over one listbox. It reads the command table and
 * the live space; it owns only its DOM, rows and keys.
 */

const PREFIXES = ['>', '@', '#', '?'] as const;
type Prefix = (typeof PREFIXES)[number];

/** The text search cap: sequential per window, never the whole scrollback. */
const MAX_TEXT_ROWS = 30;

type PaletteHost = {
    readonly root: HTMLElement;
    readonly input: HTMLInputElement;
    readonly list: HTMLElement;
    readonly commands: readonly Command[];
    defs(): readonly TermDef[];
    linesOf(key: string): readonly string[] | undefined;
    notes(): Pick<NotesController, 'keys' | 'textOf'> | undefined;
    setFocused(key: string): void;
    /** Remember the camera before a jump so back can return. */
    rememberCamera(): void;
    fitTerminal(key: string): void;
    fitNote(key: string): void;
    focusIme(): void;
};

type Row = {
    readonly label: string;
    readonly detail?: string;
    run(): void;
};

export type Palette = {
    /** Open the listbox; a summon passes the query its launch carried. */
    open(query?: string): void;
};

/** Split the input into its prefix (`>` by default) and the query after it. */
export const parseInput = (text: string): { prefix: Prefix; query: string } => {
    const value = text.trimStart();
    const first = value[0];
    const prefix = PREFIXES.find((candidate) => candidate === first) ?? '>';
    return { prefix, query: (first === prefix ? value.slice(1) : value).trim() };
};

/** A subsequence match score, or `undefined` when `query` is not in `text`. */
export const fuzzyScore = (text: string, query: string): number | undefined => {
    const haystack = text.toLowerCase();
    const needle = query.toLowerCase();
    if (!needle) return 0;
    let score = 0;
    let index = -1;
    for (const char of needle) {
        const found = haystack.indexOf(char, index + 1);
        if (found < 0) return undefined;
        // Adjacent matches and word starts score higher, so a title beats a
        // scattered match of the same letters.
        score += found === index + 1 ? 4 : 1;
        if (found === 0 || /[\s\-_/.:]/.test(haystack[found - 1] ?? '')) score += 3;
        index = found;
    }
    return score;
};

const firstLine = (text: string): string => text.split('\n')[0]?.trim() || 'untitled note';

const restOf = (text: string): string => text.split('\n').slice(1).join(' ').trim().slice(0, 80);

const commandRows = (commands: readonly Command[], query: string): Row[] =>
    commands
        .flatMap((command) => {
            const score = fuzzyScore(`${command.label} ${command.keys ?? ''}`, query);
            return score === undefined ? [] : [{ command, score }];
        })
        .sort((a, b) => b.score - a.score)
        .map(({ command }) => ({
            label: command.label,
            detail: command.keys,
            run: () => command.run(),
        }));

const windowRows = (host: PaletteHost, query: string): Row[] =>
    host.defs().flatMap((def) => {
        const cwd = def.shell.cwd?.() ?? '';
        const score = fuzzyScore(`${def.title} ${cwd}`, query);
        if (score === undefined) return [];
        const detail = [cwd, def.unread ? 'unread' : '', host.linesOf(def.key)?.at(-1)]
            .filter(Boolean)
            .join(' · ');
        return [
            {
                label: def.title,
                detail,
                run: () => {
                    host.rememberCamera();
                    host.setFocused(def.key);
                    host.fitTerminal(def.key);
                },
            },
        ];
    });

const noteRows = (host: PaletteHost, query: string): Row[] => {
    const notes = host.notes();
    if (!notes) return [];
    return notes.keys().flatMap((key) => {
        const text = notes.textOf(key) ?? '';
        if (fuzzyScore(text, query) === undefined) return [];
        return [
            {
                label: firstLine(text),
                detail: restOf(text),
                run: () => {
                    host.rememberCamera();
                    host.fitNote(key);
                },
            },
        ];
    });
};

const textRows = (host: PaletteHost, query: string): Row[] => {
    if (!query) return [];
    const rows: Row[] = [];
    for (const def of host.defs()) {
        for (const [index, line] of (host.linesOf(def.key) ?? []).entries()) {
            if (!line.trim() || fuzzyScore(line, query) === undefined) continue;
            rows.push({
                label: def.title,
                detail: `line ${index + 1}: ${line}`,
                run: () => {
                    host.rememberCamera();
                    host.setFocused(def.key);
                    host.fitTerminal(def.key);
                },
            });
            if (rows.length >= MAX_TEXT_ROWS) return rows;
        }
    }
    return rows;
};

export const mountPalette = (host: PaletteHost): Palette => {
    const { root, input, list } = host;
    let rows: readonly Row[] = [];
    let active = 0;
    let open = false;

    const activeId = (): string => `palette-opt-${active}`;

    const paint = (): void => {
        list.replaceChildren(
            ...rows.map((row, index) => {
                const option = document.createElement('li');
                option.id = `palette-opt-${index}`;
                option.setAttribute('role', 'option');
                option.setAttribute('aria-selected', String(index === active));
                const label = document.createElement('span');
                label.textContent = row.label;
                option.append(label);
                if (row.detail) {
                    const detail = document.createElement('span');
                    detail.className = 'palette-detail';
                    detail.textContent = row.detail;
                    option.append(detail);
                }
                return option;
            }),
        );
        input.setAttribute('aria-activedescendant', rows[active] ? activeId() : '');
        list.children[active]?.scrollIntoView({ block: 'nearest' });
    };

    const source = (): void => {
        const { prefix, query } = parseInput(input.value);
        rows =
            prefix === '@'
                ? windowRows(host, query)
                : prefix === '#'
                  ? noteRows(host, query)
                  : prefix === '?'
                    ? textRows(host, query)
                    : commandRows(host.commands, query);
        active = 0;
        paint();
    };

    const run = (): void => {
        const row = rows[active];
        if (!row) return;
        close();
        row.run();
        // The command owns focus when it opens a bar; otherwise typing goes
        // back to the terminal.
        if (document.activeElement === input || document.activeElement === document.body)
            host.focusIme();
    };

    const close = (): void => {
        if (!open) return;
        open = false;
        root.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        input.value = '';
        list.replaceChildren();
        rows = [];
    };

    const openPalette = (query?: string): void => {
        open = true;
        root.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        input.value = query ?? '';
        source();
        input.focus();
    };

    input.addEventListener('input', source);
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
            host.focusIme();
            return;
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            run();
            return;
        }
        if (event.key === 'Tab') {
            event.preventDefault();
            return;
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        if (!rows.length) return;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        active = (active + step + rows.length) % rows.length;
        paint();
    });

    // One palette at a time: a press outside closes it, and focus stays on
    // its input so Tab cannot reach the wall behind the listbox.
    document.addEventListener(
        'pointerdown',
        (event) => {
            if (!open || !(event.target instanceof Node)) return;
            if (!root.contains(event.target)) close();
        },
        true,
    );
    document.addEventListener('focusin', (event) => {
        if (!open || !(event.target instanceof Node)) return;
        if (!root.contains(event.target)) requestAnimationFrame(() => input.focus());
    });

    return { open: openPalette };
};
