#!/usr/bin/env node
// Stop и SubagentStop: если менялся apps/web — быстрый typecheck. Ошибки → Claude продолжает и чинит.
// Корень берём из cwd хука: у субагента это его worktree, а CLAUDE_PROJECT_DIR указывает на основной checkout.
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
let d = {}; try { d = JSON.parse(readFileSync(0, 'utf8')); } catch {}
if (d.stop_hook_active) process.exit(0);
const root = d.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
if (!existsSync(`${root}/apps/web/package.json`)) process.exit(0);
let changed = '';
try { changed = execSync('git status --porcelain -- apps/web', { cwd: root, encoding: 'utf8' }); } catch { process.exit(0); }
if (!changed.trim()) process.exit(0);
try {
  execSync(`pnpm -C apps/web exec tsc --noEmit --incremental`, { cwd: root, stdio: 'pipe', timeout: 45000 });
} catch (e) {
  const out = (e.stdout?.toString() || '') + (e.stderr?.toString() || '');
  if (e.killed) process.exit(0); // таймаут — не блокируем
  console.error('typecheck упал после правок apps/web:\n' + out.split('\n').slice(0, 30).join('\n'));
  process.exit(2);
}
process.exit(0);
