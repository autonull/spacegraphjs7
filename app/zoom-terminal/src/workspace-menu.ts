import { copyToClipboard } from '@spacegraphjs/renderer';
import { barKeys, closeBar, openBar } from './util';
import type { Workspace } from './workspace';

/**
 * The Workspace menu: save the wall under a new name, switch to another
 * one, reset to the seed Welcome wall, or move it as JSON. The bar takes a
 * name for save/switch and the pasted document for an import.
 *
 * A document operation applies on the next boot: the page reloads once the
 * write landed, so the workspace, its camera and its notes all boot once.
 */

type Mode = 'save' | 'switch' | 'import';

type WorkspaceMenuHost = {
    readonly trigger: HTMLElement;
    readonly bar: HTMLElement;
    readonly input: HTMLInputElement;
    readonly okButton: HTMLElement;
    readonly cancelButton: HTMLElement;
    readonly saveAsButton: HTMLElement;
    readonly switchButton: HTMLElement;
    readonly resetButton: HTMLElement;
    readonly newWindowButton: HTMLElement;
    readonly permalinkButton: HTMLElement;
    readonly exportButton: HTMLElement;
    readonly importButton: HTMLElement;
    readonly wall: Workspace;
    /** Persist the live windows and the notes before a document operation. */
    saveNow(): void;
    /** This view as a permalink (workspace, camera and focused card). */
    permalink(): string;
    status(text: string): void;
};

export type WorkspaceMenu = {
    saveAs(name: string): string;
    switchTo(name: string): boolean;
    reset(): void;
    exportJson(): string;
    importJson(text: string): boolean;
    /** Open this wall in another window: each window pins its own wall. */
    openWindow(): void;
    /** Label the trigger with the current workspace. */
    paint(): void;
};

/** A write applies on the next boot: reload once it has landed. */
const reloadSoon = (): void => {
    setTimeout(() => location.reload(), 0);
};

export const mountWorkspaceMenu = (host: WorkspaceMenuHost): WorkspaceMenu => {
    const { wall } = host;
    let mode: Mode = 'save';

    const close = (): void => closeBar(host.bar, host.input);

    const paint = (): void => {
        const label = wall.doc().name;
        host.trigger.textContent = label;
        host.trigger.title = `Workspace: ${label} — save as, switch or export it`;
    };

    const saveAs = (name: string): string => {
        host.saveNow();
        const slug = wall.saveAs(name);
        host.status(`saved as ${slug}`);
        reloadSoon();
        return slug;
    };

    const switchTo = (name: string): boolean => {
        host.saveNow();
        if (!wall.switchTo(name)) {
            host.status(`no workspace ${name} — ${wall.doc().name} stays`);
            return false;
        }
        reloadSoon();
        return true;
    };

    const reset = (): void => {
        host.saveNow();
        wall.reset();
        reloadSoon();
    };

    const exportJson = (): string => {
        host.saveNow();
        wall.flush();
        return wall.exportJson();
    };

    const copyPermalink = (): void => {
        const link = host.permalink();
        void copyToClipboard(link).then((ok) =>
            host.status(ok ? 'link copied' : 'link: clipboard is blocked'),
        );
    };

    const openWindow = (): void => {
        host.saveNow();
        wall.flush();
        const url = new URL(location.href);
        url.searchParams.set('workspace', wall.slug);
        window.open(url, '_blank', 'noopener');
    };

    const importJson = (text: string): boolean => {
        host.saveNow();
        if (!wall.importJson(text)) {
            host.status('import: not a workspace document');
            return false;
        }
        reloadSoon();
        return true;
    };

    const submit = (): void => {
        const text = host.input.value.trim();
        if (mode === 'import') {
            if (importJson(text)) close();
            return;
        }
        if (!text) return;
        close();
        if (mode === 'save') saveAs(text);
        else switchTo(text);
    };

    const start = (next: Mode): void => {
        mode = next;
        host.bar.setAttribute(
            'aria-label',
            next === 'save'
                ? 'Save workspace as'
                : next === 'switch'
                  ? 'Switch workspace'
                  : 'Import workspace JSON',
        );
        host.input.placeholder = next === 'import' ? 'paste workspace JSON' : 'workspace name';
        openBar(host.bar, host.input, next === 'save' ? wall.doc().name : '');
    };

    barKeys(host.input, submit, close);
    host.okButton.addEventListener('click', submit);
    host.cancelButton.addEventListener('click', close);
    host.saveAsButton.addEventListener('click', () => start('save'));
    host.switchButton.addEventListener('click', () => start('switch'));
    host.importButton.addEventListener('click', () => start('import'));
    host.resetButton.addEventListener('click', reset);
    host.newWindowButton.addEventListener('click', openWindow);
    host.permalinkButton.addEventListener('click', copyPermalink);
    host.exportButton.addEventListener('click', () => {
        const text = exportJson();
        void copyToClipboard(text).then((ok) =>
            host.status(ok ? `exported ${text.length} bytes` : 'export: clipboard is blocked'),
        );
    });

    paint();
    return { saveAs, switchTo, reset, exportJson, importJson, openWindow, paint };
};
