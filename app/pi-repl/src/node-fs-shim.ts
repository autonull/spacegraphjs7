// Browser stand-in for `node:fs`, which `tui`'s terminal module imports for its real
// stdout path. The headless `createTestApp` path this demo uses never calls it.
export const writeSync = (): never => {
    throw new Error('node:fs is unavailable in the browser');
};
