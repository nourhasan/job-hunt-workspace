#!/usr/bin/env node
// Copies the canonical job-hunt skill to every AI tool's expected location.
// Source of truth: .claude/skills/job-hunt/SKILL.md  (edit ONLY that file, then run this)
//
//   node tools/sync-skills.mjs          write all copies
//   node tools/sync-skills.mjs --check  exit 1 if any copy is missing or out of date
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = '.claude/skills/job-hunt/SKILL.md';
const raw = fs.readFileSync(path.join(ROOT, SRC), 'utf8').replace(/\r\n/g, '\n');
const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
if (!m) { console.error(`${SRC} has no YAML frontmatter`); process.exit(1); }
const front = m[1];
const body = m[2].trimStart();
const desc = (front.match(/^description:\s*(.+)$/m) || [])[1] || 'Job-hunting workflow for this workspace.';
const note = `<!-- GENERATED from ${SRC} by tools/sync-skills.mjs. Do not edit here: edit the source and re-run the script. -->\n\n`;

const targets = [
  // Agent Skills standard (SKILL.md + name/description frontmatter)
  { file: '.agents/skills/job-hunt/SKILL.md', tool: 'Codex (and other Agent Skills tools)', text: `---\n${front}\n---\n\n${note}${body}` },
  { file: '.gemini/skills/job-hunt/SKILL.md', tool: 'Gemini CLI', text: `---\n${front}\n---\n\n${note}${body}` },
  { file: '.agent/skills/job-hunt/SKILL.md', tool: 'Antigravity (skill)', text: `---\n${front}\n---\n\n${note}${body}` },
  // Antigravity workflow -> invoked as /job-hunt
  { file: '.agent/workflows/job-hunt.md', tool: 'Antigravity (/job-hunt workflow)', text: `---\ndescription: ${desc}\n---\n\n${note}${body}` },
  // Plain copy for chat apps without file access (upload as a knowledge file)
  { file: 'ai-exports/chatgpt/job-hunt-skill.md', tool: 'ChatGPT / web chat (knowledge file)', text: `${note}# job-hunt skill\n\n> ${desc}\n\n${body}` },
];

const check = process.argv.includes('--check');
let stale = 0;
for (const t of targets) {
  const abs = path.join(ROOT, t.file);
  const cur = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n') : null;
  const ok = cur === t.text;
  if (check) { if (!ok) { stale++; console.log(`STALE  ${t.file}  (${t.tool})`); } else console.log(`ok     ${t.file}`); continue; }
  if (ok) { console.log(`same   ${t.file}  (${t.tool})`); continue; }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, t.text);
  console.log(`wrote  ${t.file}  (${t.tool})`);
}
if (check && stale) { console.log(`\n${stale} copy(ies) out of date. Run: node tools/sync-skills.mjs`); process.exit(1); }
