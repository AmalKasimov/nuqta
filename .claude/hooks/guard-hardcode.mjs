#!/usr/bin/env node
// PostToolUse(Edit|Write|MultiEdit): ловит хардкод в apps/web. Exit 2 = Claude видит причину и исправляет.
import { readFileSync, existsSync } from 'node:fs';
import { relative } from 'node:path';

let input = '';
try { input = readFileSync(0, 'utf8'); } catch { process.exit(0); }
let data; try { data = JSON.parse(input); } catch { process.exit(0); }
const file = data?.tool_input?.file_path || data?.tool_input?.path;
if (!file || !existsSync(file)) process.exit(0);
// Путь относительно apps/web ищем в самом пути: в worktree субагента файл лежит вне CLAUDE_PROJECT_DIR.
const m = file.replaceAll('\\', '/').match(/(?:^|\/)((?:apps\/web|packages\/ui-kit)\/.+)$/);
const rel = m ? m[1] : relative(process.env.CLAUDE_PROJECT_DIR || process.cwd(), file).replaceAll('\\', '/');

if (!/^(apps\/web|packages\/ui-kit)\/.+\.(tsx?|css)$/.test(rel)) process.exit(0);
// Разрешённые места для «сырых» значений
const allow = [
  /^apps\/web\/app\/globals\.css$/, /^apps\/web\/lib\/chat\/(prompts|scripted)/, /^packages\/ui-kit\/(tokens|styles)\//, /^apps\/web\/messages\//, /^apps\/web\/lib\/tokens\//,
  /^apps\/web\/styles\//, /^apps\/web\/mocks\//, /^apps\/web\/i18n\//, /^apps\/web\/motion\/tokens\.ts$/,
  /^apps\/web\/lib\/format\.ts$/, /^apps\/web\/lib\/clock\.ts$/, /^apps\/web\/lib\/data\//, /^apps\/web\/config\.ts$/, /\.test\.tsx?$/, /\.stories\.tsx?$/, /^apps\/web\/dev\//,
];
if (allow.some((r) => r.test(rel))) process.exit(0);

const src = readFileSync(file, 'utf8');
const lines = src.split('\n');
const problems = [];
lines.forEach((line, i) => {
  const t = line.trim();
  if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('import ')) return;
  if (/#[0-9a-fA-F]{3,8}\b/.test(line) && !/var\(--/.test(line) && !/(href|id)=["']#/.test(line))
    problems.push(`${i + 1}: hex-цвет — используй токен`);
  if (/\b(rgb|rgba|hsl|oklch)\(/.test(line) && !rel.endsWith('.css'))
    problems.push(`${i + 1}: цвет функцией — используй токен`);
  if (/\b[a-z-]+-\[(#|\d+(\.\d+)?(px|rem|ms|s)\b)/.test(line))
    problems.push(`${i + 1}: произвольное значение Tailwind [..] — используй токен из globals.css (@theme)`);
  if (/\.(tsx|ts)$/.test(rel) && /['"`>][^'"`<>{}]*[А-Яа-яЁё][^'"`<>{}]*['"`<]/.test(line) && !/\bt\(/.test(line))
    problems.push(`${i + 1}: русский текст в коде — вынеси в i18n (ru и uz)`);
  if (/new Date\(\s*\)|Date\.now\(\)/.test(line) && !/motion|freshness|perf/i.test(rel))
    problems.push(`${i + 1}: текущее время — используй apps/web/lib/clock.ts (демо-время)`);
  if (/\b(translate|scale|rotate|skew)-[\w[\]./-]+/.test(line) && /<motion\./.test(line))
    problems.push(`${i + 1}: Tailwind transform на элементе Motion — конфликт transform`);
});

if (problems.length) {
  console.error(`guard-hardcode: ${rel}\n` + problems.slice(0, 15).map((p) => '  - ' + p).join('\n') +
    (problems.length > 15 ? `\n  …и ещё ${problems.length - 15}` : '') +
    '\nПравило CLAUDE.md «ноль хардкода». Исправь, если это не ложное срабатывание (тогда объясни в ответе).');
  process.exit(2);
}
process.exit(0);
