import { parseNavigation } from '@spacegraphjs/search';
import { CommandRegistry, type Command } from 'spacegraphjs/commands';
import { PROFILES, type ProfileID } from 'pi-kit/durable';
import { isRung, RUNG_IDS, type Rung } from 'pi-kit/durable';
import { VIEW_NAMES, type ViewName } from 'pi-kit/durable';

export type LayoutName = 'grid' | 'radial' | 'timeline' | 'column' | 'lanes';
export type LensCommand =
    | { readonly kind: 'mode'; readonly value: string }
    | { readonly kind: 'view'; readonly value: ViewName }
    | { readonly kind: 'rung'; readonly value: Rung }
    | { readonly kind: 'asOf'; readonly value: number }
    | { readonly kind: 'tab'; readonly value: string }
    | { readonly kind: 'layout'; readonly value: LayoutName }
    | {
          readonly kind: 'find';
          readonly value: string;
          readonly status?: string;
          readonly nodeKind?: string;
      }
    | { readonly kind: 'focus'; readonly value: string }
    | { readonly kind: 'why' }
    | { readonly kind: 'profile'; readonly value: ProfileID }
    | { readonly kind: 'verb'; readonly value: string }
    | { readonly kind: 'help' };

export const LAYOUT_NAMES: readonly LayoutName[] = [
    'grid',
    'radial',
    'timeline',
    'column',
    'lanes',
];

/** Surface verbs come from the one profile registry; Lens, console and palette share them. */
export const SURFACE_VERBS: readonly string[] = [
    ...new Set(PROFILES.flatMap((profile) => profile.modules.flatMap((entry) => entry.commands))),
].filter((verb) => !['focus', 'find', 'search', 'why', 'prompt', 'help'].includes(verb));

const entry = (id: string, label: string, group: string): Command => ({
    id: `lens.${group}.${id}`,
    label,
    group,
});

/** One contributed command set drives completion and help; the parser below stays the grammar. */
export const LENS_COMMANDS = new CommandRegistry([
    ...[
        'mode',
        'view',
        'rung',
        'as of',
        'tab',
        'layout',
        'find',
        'focus',
        'why',
        'help',
        'ctx',
    ].map((verb) => entry(verb, verb, 'grammar')),
    ...VIEW_NAMES.map((view) => entry(view, view, 'surface')),
    ...RUNG_IDS.map((rung) => entry(rung, rung, 'scale')),
    ...LAYOUT_NAMES.map((layout) => entry(layout, layout, 'placement')),
    ...PROFILES.map((profile) => entry(profile.id, profile.id, 'profile')),
    ...SURFACE_VERBS.map((verb) => entry(verb, verb, 'verbs')),
]);

const MNEMONICS: Readonly<Record<string, ViewName>> = {
    s: 'graph',
    t: 'tasks',
    m: 'timeline',
    f: 'diff',
    d: 'docs',
    p: 'transcript',
    c: 'trace',
    b: 'graph',
    i: 'graph',
};

const findCommand = (tokens: readonly string[]): LensCommand | undefined => {
    const status = tokens.find((token) => token.startsWith('status:'))?.slice('status:'.length);
    const nodeKind = tokens.find((token) => token.startsWith('kind:'))?.slice('kind:'.length);
    const value = tokens
        .filter((token) => !token.startsWith('status:') && !token.startsWith('kind:'))
        .join(' ');
    if (!value) return undefined;
    return {
        kind: 'find',
        value,
        ...(status ? { status } : {}),
        ...(nodeKind ? { nodeKind } : {}),
    };
};

/** One command grammar for view, landmark, time, tab, layout and node lookup. */
export const parseLens = (query: string): LensCommand | undefined => {
    const mnemonic = parseNavigation(query);
    if (mnemonic && MNEMONICS[mnemonic.key])
        return { kind: 'view', value: MNEMONICS[mnemonic.key]! };
    const [verb, ...rest] = query.trim().toLowerCase().split(/\s+/);
    if (!verb) return undefined;
    const value = rest.join(' ');
    if (verb === 'mode' && value) return { kind: 'mode', value };
    if (verb === 'view')
        return VIEW_NAMES.includes(value as ViewName)
            ? { kind: 'view', value: value as ViewName }
            : undefined;
    if (verb === 'rung') return isRung(value) ? { kind: 'rung', value } : undefined;
    if ((verb === 'as' && rest[0] === 'of') || verb === 'asof') {
        const seq = Number(rest[verb === 'asof' ? 0 : 1]);
        return Number.isFinite(seq) ? { kind: 'asOf', value: seq } : undefined;
    }
    if (verb === 'tab' && value) return { kind: 'tab', value };
    if (verb === 'layout')
        return LAYOUT_NAMES.includes(value as LayoutName)
            ? { kind: 'layout', value: value as LayoutName }
            : undefined;
    if ((verb === 'find' || verb === 'f') && rest.length) return findCommand(rest);
    if (verb === 'focus' && value) return { kind: 'focus', value };
    if (verb === 'why') return { kind: 'why' };
    if (verb === 'ctx' || verb === 'context') return { kind: 'verb', value: query.trim() };
    if (verb === 'profile')
        return PROFILES.some((profile) => profile.id === value)
            ? { kind: 'profile', value: value as ProfileID }
            : undefined;
    if (SURFACE_VERBS.includes(verb)) return { kind: 'verb', value: query.trim() };
    if (verb === 'help' || verb === '?') return { kind: 'help' };
    return undefined;
};

/** Prefix completion over the same vocabulary the parser accepts. */
export const lensCompletions = (prefix: string): readonly string[] =>
    LENS_COMMANDS.filter(prefix.trim().toLowerCase())
        .map((command) => command.label)
        .slice(0, 8);

export const LENS_HELP =
    'mode <id> · view <name> · rung <landmark> · as of <seq> · tab <id> · layout <grid|radial|timeline|column|lanes> · find <text> [status:<s>] [kind:<k>] · focus <id> · why · profile <chat|operator|studio> · ctx [open|close] · task · agent · plan · steer <text> · approve · retry · window <open|focus|close>';
