import { execFileSync } from 'node:child_process';
for (const [command, args] of [
  ['npm', ['run', 'typecheck']],
  ['python', ['-m', 'compileall', '-q', 'dummy', 'tools']],
  ['python', ['-m', 'tools.verify_boundaries']],
]) execFileSync(command, args, { stdio: 'inherit' });
