// Développement de l'API PFE autonome : recompile à chaque modification (tsc --watch) et redémarre le
// serveur (node --watch). Les paquets du socle dont dépend l'API sont compilés avant par Nx
// (dependsOn ^build) : après une modification dans le socle, relancer `pnpm dev`.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const tsc = require.resolve('typescript/bin/tsc');
const run = (args) => spawn(process.execPath, args, { stdio: 'inherit' });

const compiler = run([tsc, '-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput']);
while (!existsSync('dist/main.js')) await sleep(500);
const server = run(['--watch', '--enable-source-maps', 'dist/main.js']);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    compiler.kill();
    server.kill();
    process.exit(0);
  });
}
