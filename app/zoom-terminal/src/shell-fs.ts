/** The virtual filesystem behind the simulated shell (shell-app.ts). */

export const HOME = '/home/dev';

export type ShellFs = {
    dirs: Map<string, string[]>;
    files: Map<string, string>;
};

export const seedFs = (): ShellFs => ({
    dirs: new Map([
        ['/', ['home/']],
        ['/home', ['dev/']],
        [HOME, ['README.md', 'notes.txt', 'package.json', 'src/', 'logs/']],
        [`${HOME}/src`, ['main.ts', 'shell.ts']],
        [`${HOME}/logs`, ['build.log']],
    ]),
    files: new Map([
        [
            `${HOME}/README.md`,
            [
                '# zoom-terminal',
                '',
                'Every shell is a window in one zoomable space.',
                'Hover a window: amber head moves it, green corner resizes it.',
                'Click inside to type; Esc releases the keyboard to the camera.',
                'Double-click dives the camera into that window.',
            ].join('\n'),
        ],
        [
            `${HOME}/notes.txt`,
            [
                '- watch the logs terminal: its worker heartbeats glow here',
                '- try: build, top, worker',
            ].join('\n'),
        ],
        [`${HOME}/package.json`, '{\n  "name": "zoom-terminal",\n  "private": true\n}'],
        [`${HOME}/src/main.ts`, "// entry\nconsole.log('zoom');"],
        [`${HOME}/src/shell.ts`, '// shell app lives in src/shell-app.ts'],
        [`${HOME}/logs/build.log`, 'last build: ok (2.1s)'],
    ]),
});

/** The prompt's short cwd: `~` for home itself. */
export const shortCwd = (cwd: string): string =>
    cwd === HOME ? '~' : cwd.startsWith(`${HOME}/`) ? `~${cwd.slice(HOME.length)}` : cwd;

/** Absolute path with `.`/`..` resolved against `cwd` (or `~` for home). */
export const resolvePath = (cwd: string, arg: string): string => {
    const joined =
        arg === '~' || arg.startsWith('~/')
            ? HOME + arg.slice(1)
            : arg.startsWith('/')
              ? arg
              : `${cwd}/${arg}`;
    const parts = joined.split('/').reduce<string[]>((acc, segment) => {
        if (segment === '' || segment === '.') return acc;
        return segment === '..' ? acc.slice(0, -1) : [...acc, segment];
    }, []);
    return `/${parts.join('/')}`;
};

/** Split an absolute path into its parent directory and entry name. */
export const parentAndName = (path: string): { parent: string; name: string } => {
    const cut = path.lastIndexOf('/');
    return { parent: path.slice(0, cut) || '/', name: path.slice(cut + 1) };
};

/** List `entry` in `parent` once; false when the parent directory is missing. */
export const linkEntry = (fs: ShellFs, parent: string, entry: string): boolean => {
    const entries = fs.dirs.get(parent);
    if (!entries) return false;
    if (!entries.includes(entry)) entries.push(entry);
    return true;
};

/** The words of a command line: whitespace runs collapse. */
export const words = (line: string): string[] => line.split(/\s+/).filter(Boolean);
