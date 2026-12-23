// `npm run build` with SITE_DATA=fallback: the build the visual suite runs against (a set environment
// variable that works the same in PowerShell, cmd and bash).
import { spawnSync } from 'node:child_process';
const r = spawnSync('npm run build', { stdio: 'inherit', shell: true, env: { ...process.env, SITE_DATA: 'fallback' } });
process.exit(r.status ?? 1);
