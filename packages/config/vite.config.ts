import { libConfig } from '../lib-vite.config';

export default libConfig({ index: 'src/index.ts', library: 'src/library.ts' }, [
    /^@spacegraphjs\//,
    /^spacegraphjs(\/.*)?$/,
]);
