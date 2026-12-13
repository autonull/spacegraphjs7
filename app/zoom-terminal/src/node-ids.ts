/** The graph node ids: a window key plus the surface suffix it names. */

export const SCREEN_SUFFIX = ':screen';
export const FRAME_SUFFIX = ':frame';
export const PANEL_SUFFIX = ':panel';
export const KEYBOARD_SUFFIX = ':keyboard';
export const NOTE_PREFIX = 'note:';

export const screenId = (key: string): string => `${key}${SCREEN_SUFFIX}`;
export const frameId = (key: string): string => `${key}${FRAME_SUFFIX}`;
export const panelId = (key: string): string => `${key}${PANEL_SUFFIX}`;
export const keyboardId = (key: string): string => `${key}${KEYBOARD_SUFFIX}`;
export const noteId = (id: string): string => `${NOTE_PREFIX}${id}`;
/** The note id inside a note key (`note:a` → `a`). */
export const noteIdOf = (key: string): string => key.slice(NOTE_PREFIX.length);

/** The key in front of a node-id suffix (`build:frame` → `build`), when it matches. */
export const keyOfSuffixed = (id: string | undefined, suffix: string): string | undefined =>
    id?.endsWith(suffix) ? id.slice(0, -suffix.length) : undefined;

/** A node id's owner key: `build:12` → `build`, `note:3` → `note:3`. */
export const keyOfNode = (id: string): string =>
    id.startsWith(NOTE_PREFIX) ? id : id.slice(0, Math.max(0, id.lastIndexOf(':')));
