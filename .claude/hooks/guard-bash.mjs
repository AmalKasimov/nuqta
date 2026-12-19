#!/usr/bin/env node
// PreToolUse(Bash): блокирует разрушительные команды.
import { readFileSync } from 'node:fs';
let d; try { d = JSON.parse(readFileSync(0, 'utf8')); } catch { process.exit(0); }
const cmd = d?.tool_input?.command || '';
const rules = [
  [/git\s+push\b.*(--force|-f\b)/, 'force push запрещён'],
  [/git\s+reset\s+--hard/, 'reset --hard уничтожает работу — спроси человека'],
  [/rm\s+-rf?\s+(\/|~|\.\s*$|\*|docs\b)/, 'удаление корня/docs запрещено'],
  // .env — только как имя файла, не `import.meta.env` в тексте (22.11 ложно блокировало запись AGENTS.md).
  [/(cat|less|head|tail)\s+[^|;&\n]*(?<!import\.meta|process)\.env(?!\.example\b)[\w.*?-]*(?=$|[\s'";|&)])/m, 'читать .env нельзя'],
];
for (const [re, why] of rules) if (re.test(cmd)) { console.error(`guard-bash: ${why}: ${cmd}`); process.exit(2); }
process.exit(0);
