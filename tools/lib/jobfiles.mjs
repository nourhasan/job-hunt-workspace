// Shared helpers for job folders: timestamps, draft fingerprints, approval state, notes.md timeline.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const JOBS = path.join(ROOT, 'jobs');

export const pad = (n, w = 2) => String(n).padStart(w, '0');
export const fmtDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fmtStamp = d => `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const rel = p => path.relative(ROOT, p).split(path.sep).join('/');

export const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
export const writeJson = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n');

// The two drafts every application needs, in gate order.
export const DRAFTS = [
  { kind: 'resume', file: 'resume.json', label: 'Resume' },
  { kind: 'cover_letter', file: 'cover-letter.json', label: 'Cover letter' },
];

// Fingerprint of a draft's content. `meta` is excluded so marking a draft approved doesn't change it;
// any edit to the actual content does, which invalidates the approval.
export function draftHash(doc) {
  const { meta, ...content } = doc;
  return crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 12);
}

// Approval state of one draft in a job folder: 'missing' | 'not approved' | 'changed since approval' | 'approved'.
export function approvalState(jobDir, job, d) {
  const f = path.join(jobDir, 'drafts', d.file);
  if (!fs.existsSync(f)) return { state: 'missing' };
  const a = job.approvals || {};
  const at = a[`${d.kind}_draft`];
  const hash = a[`${d.kind}_hash`];
  if (!at || !hash) return { state: 'not approved' };
  if (hash !== draftHash(readJson(f))) return { state: 'changed since approval', at };
  return { state: 'approved', at };
}

// jobs/<NNN_...>/ folder for a file inside it, or null if the file isn't in a job folder.
export function jobDirOf(file) {
  const r = path.relative(JOBS, path.resolve(file));
  if (!r || r.startsWith('..') || path.isAbsolute(r)) return null;
  const first = r.split(path.sep)[0];
  return /^\d{3,}_/.test(first) ? path.join(JOBS, first) : null;
}

export function jobDirByIndex(idx) {
  if (!fs.existsSync(JOBS)) return null;
  const hit = fs.readdirSync(JOBS, { withFileTypes: true })
    .find(d => d.isDirectory() && /^\d{3,}_/.test(d.name) && parseInt(d.name, 10) === Number(idx));
  return hit ? path.join(JOBS, hit.name) : null;
}

// Append "- <line>" to the "## Timeline" list of a notes.md (any line endings); falls back to the end of the file.
export function appendTimeline(notesFile, text) {
  if (!fs.existsSync(notesFile)) return false;
  const txt = fs.readFileSync(notesFile, 'utf8');
  const eol = txt.includes('\r\n') ? '\r\n' : '\n';
  const line = `- ${String(text).replace(/\s*\r?\n\s*/g, ' / ')}`;
  const re = /## Timeline[ \t]*\r?\n(?:[ \t]*\r?\n)?(?:- .*\r?\n)*/;
  const out = re.test(txt)
    ? txt.replace(re, m => `${m}${line}${eol}`)
    : `${txt.replace(/\s*$/, '')}${eol}${eol}${line}${eol}`;
  fs.writeFileSync(notesFile, out);
  return true;
}
