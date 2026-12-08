import { runDev } from '../../../script/dev-runner';

const args = process.argv.slice(2);
runDev([
    ['pnpm', ['exec', 'tsx', 'server/pty-host.ts']],
    ['pnpm', ['exec', 'vite', '--config', 'vite.config.ts', ...args]],
]);
