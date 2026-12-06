import { runDev } from '../../../script/dev-runner';

const args = process.argv.slice(2);
runDev([
    // The real Pi Durable harness server (faux provider unless configured otherwise).
    ['pnpm', ['--dir', '../pi-durable', 'exec', 'tsx', 'src/server.ts']],
    ['pnpm', ['exec', 'vite', '--config', 'vite.config.ts', ...args]],
]);
