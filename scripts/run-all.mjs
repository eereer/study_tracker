import { spawnSync } from 'node:child_process';

const isWindows = process.platform === 'win32';
const npmBin = isWindows ? 'npm.cmd' : 'npm';
const scripts = process.argv.slice(2);

for (const script of scripts) {
  const result = spawnSync(npmBin, ['run', script], {
    stdio: 'inherit',
    shell: isWindows,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
