/* global console, process */

import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, '..');
const tsconfigPath = process.argv[2] ?? 'tsconfig.build.json';

const candidates = [
  resolve(projectRoot, 'node_modules', 'typescript', 'bin', 'tsc'),
  resolve(projectRoot, '..', '..', 'node_modules', 'typescript', 'bin', 'tsc'),
];

const compiler = candidates.find((candidate) => existsSync(candidate));

if (!compiler) {
  console.error('TypeScript compiler not found.');
  process.exit(1);
}

const result = spawnSync(
  process.execPath,
  [compiler, '--project', tsconfigPath, '--noEmit'],
  {
    cwd: projectRoot,
    stdio: 'inherit',
  },
);

process.exit(result.status ?? 1);
