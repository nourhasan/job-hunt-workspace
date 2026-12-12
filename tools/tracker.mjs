#!/usr/bin/env node
// Job-hunt tracker CLI. Maintains ../job-tracker.xlsx and ../jobs/<NNN_...>/ folders.
// Run from anywhere:  node tools/tracker.mjs <command> [...]
// Commands: init | new | sync | update | approve | show | list | followups | check | help
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRAFTS, appendTimeline, approvalState, draftHash, jobDirByIndex, readJson, writeJson } from './lib/jobfiles.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const XLSX = path.join(ROOT, 'job-tracker.xlsx');
const JOBS = path.join(ROOT, 'jobs');
const PREFS = path.join(ROOT, 'profile', 'preferences.json');
const SHEET = 'Applications';
const HIST = 'Status History';
const LISTS = 'Lists';

// ---- Column schema (order = column order in Excel). `key` is what you pass to `update`.
const COLS = [
  { key: 'index', header: '#', width: 6 },
  { key: 'created', header: 'Created', width: 17 },
  { key: 'company', header: 'Company', width: 22 },
  { key: 'role', header: 'Job Title', width: 28 },
  { key: 'status', header: 'Status', width: 14 },
  { key: 'fit_score', header: 'Fit /10', width: 8 },
  { key: 'applied_on', header: 'Applied On', width: 12 },
  { key: 'offered_salary', header: 'Offered Salary', width: 16 },
  { key: 'expected_salary', header: 'Expected Salary', width: 16 },
  { key: 'current_salary', header: 'Current Salary', width: 16 },
  { key: 'experience_required', header: 'Experience Req.', width: 14 },
  { key: 'seniority', header: 'Seniority', width: 12 },
  { key: 'key_skills', header: 'Key Skills Required', width: 34 },
  { key: 'education_required', header: 'Education Req.', width: 18 },
  { key: 'location', header: 'Location', width: 16 },
  { key: 'work_mode', header: 'Work Mode', width: 11 },
  { key: 'job_type', header: 'Job Type', width: 11 },
  { key: 'deadline', header: 'Deadline', width: 12 },
  { key: 'job_url', header: 'Job Post Link', width: 36, link: 'url' },
  { key: 'company_website', header: 'Company Website', width: 24, link: 'url' },
  { key: 'industry', header: 'Industry', width: 16 },
  { key: 'applied_via', header: 'Applied Via', width: 14 },
  { key: 'resume_file', header: 'Resume Sent', width: 30, link: 'file' },
  { key: 'cover_letter_file', header: 'Cover Letter Sent', width: 30, link: 'file' },
  { key: 'feedback', header: 'Feedback?', width: 10 },
  { key: 'feedback_date', header: 'Feedback Date', width: 13 },
  { key: 'feedback_summary', header: 'Feedback Summary', width: 34 },
  { key: 'next_action', header: 'Next Action', width: 26 },
  { key: 'next_action_date', header: 'Next Action Date', width: 14 },
  { key: 'notice_period', header: 'Notice Period', width: 13 },
  { key: 'expected_joining', header: 'Expected Joining', width: 15 },
  { key: 'source', header: 'Source', width: 12 },
  { key: 'contact', header: 'Contact', width: 24 },
  { key: 'job_dir', header: 'Job Folder', width: 42, link: 'file' },
  { key: 'remarks', header: 'Notes / Remarks', width: 40 },
  { key: 'last_updated', header: 'Last Updated', width: 17 },
];
const KEYS = COLS.map(c => c.key);
const colNo = k => KEYS.indexOf(k) + 1;
const DATE_KEYS = ['applied_on', 'feedback_date', 'next_action_date', 'deadline', 'expected_joining'];
const READONLY_KEYS = ['index', 'created', 'job_dir', 'last_updated'];
// Vacancy facts that live in job.json and are pushed to the tracker by `sync`.
const SYNC_FIELDS = ['company', 'role', 'job_url', 'source', 'location', 'work_mode', 'job_type', 'offered_salary', 'deadline', 'contact',
  'experience_required', 'seniority', 'key_skills', 'education_required', 'company_website', 'industry', 'fit_score'];

// ---- Status pipeline
const STATUSES = {
  Draft: ['Folder + research created; resume/cover letter drafts awaiting approval', 'FFF2F2F2'],
  Ready: ['Approved resume + cover letter DOCX built, not yet submitted', 'FFDDEBF7'],
  Applied: ['Application submitted', 'FFBDD7EE'],
  Screening: ['HR/recruiter contact or phone screen', 'FFFFF2CC'],
  Assessment: ['Test / assignment / take-home', 'FFFFE699'],
  Interview: ['Interview stage (note the round in remarks)', 'FFF8CBAD'],
  Offer: ['Offer received', 'FFC6EFCE'],
  Accepted: ['Offer accepted', 'FF92D050'],
  Declined: ['I declined the offer', 'FFD9D9D9'],
  Rejected: ['Employer rejected', 'FFFFC7CE'],
  Withdrawn: ['I withdrew my application', 'FFD9D9D9'],
  'No Response': ['No reply after follow-ups (ghosted)', 'FFE7E6E6'],
  'On Hold': ['Paused by employer or me', 'FFEDEDED'],
};
const ACTIVE = ['Applied', 'Screening', 'Assessment', 'Interview'];

// ---- Helpers
const pad = (n, w = 2) => String(n).padStart(w, '0');
const now = () => new Date();
const fmtDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtStamp = d => `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dirStamp = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
const slug = (s, max = 40) =>
  String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, ' ').replace(/[_\s-]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/g, '') || 'na';
const rel = p => path.relative(ROOT, p).split(path.sep).join('/');
const die = msg => { console.error(`ERROR: ${msg}`); process.exit(1); };

function cellText(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return fmtDate(v);
  if (typeof v === 'object') {
    if ('text' in v) return cellText(v.text);
    if ('richText' in v) return v.richText.map(r => r.text).join('');
    if ('result' in v) return cellText(v.result);
    if ('hyperlink' in v) return String(v.hyperlink);
  }
  return String(v);
}

function normDate(v) {
  const s = String(v).trim();
  if (!s) return '';
  const low = s.toLowerCase();
  const d = now();
  if (low === 'today') return fmtDate(d);
  if (low === 'tomorrow') { d.setDate(d.getDate() + 1); return fmtDate(d); }
  const m = low.match(/^\+(\d+)d$/); // e.g. +7d
  if (m) { d.setDate(d.getDate() + Number(m[1])); return fmtDate(d); }
  return s; // free text allowed (e.g. "Immediate", "30 days after offer")
}

// job.json value as it should appear in the tracker
function syncValue(job, k) {
  let v = job[k] ?? '';
  if (Array.isArray(v)) v = v.join(', ');
  v = String(v);
  return k === 'deadline' ? normDate(v) : v;
}

function normStatus(v) {
  const hit = Object.keys(STATUSES).find(s => s.toLowerCase() === String(v).trim().toLowerCase());
  if (!hit) die(`Unknown status "${v}". Allowed: ${Object.keys(STATUSES).join(', ')}`);
  return hit;
}

function loadPrefs() {
  try { return JSON.parse(fs.readFileSync(PREFS, 'utf8')); } catch { return {}; }
}

function parseArgs(argv) {
  const flags = {}; const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2).replace(/-/g, '_');
      const nx = argv[i + 1];
      if (nx === undefined || nx.startsWith('--')) flags[k] = true; else { flags[k] = nx; i++; }
    } else pos.push(a);
  }
  return { flags, pos };
}

// ---- Workbook I/O
async function loadWb() {
  const wb = new ExcelJS.Workbook();
  if (fs.existsSync(XLSX)) await wb.xlsx.readFile(XLSX);
  ensureSheets(wb);
  return wb;
}

function ensureSheets(wb) {
  let ws = wb.getWorksheet(SHEET);
  if (!ws) {
    ws = wb.addWorksheet(SHEET, { properties: { tabColor: { argb: 'FF2F5597' } } });
    ws.addRow(COLS.map(c => c.header));
  }
  let h = wb.getWorksheet(HIST);
  if (!h) {
    h = wb.addWorksheet(HIST);
    h.addRow(['Timestamp', '#', 'Company', 'Role', 'From', 'To', 'Note']);
  }
  let l = wb.getWorksheet(LISTS);
  if (!l) {
    l = wb.addWorksheet(LISTS);
    l.addRow(['Status', 'Meaning']);
    for (const [s, [m]] of Object.entries(STATUSES)) l.addRow([s, m]);
    l.addRow([]);
    l.addRow(['Column keys for `node tools/tracker.mjs update <#> key=value`']);
    for (const c of COLS) l.addRow([c.key, c.header]);
  }
}

function styleWb(wb) {
  const ws = wb.getWorksheet(SHEET);
  const thin = { style: 'thin', color: { argb: 'FFBFBFBF' } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  COLS.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.width;
    const hc = ws.getRow(1).getCell(i + 1);
    hc.value = c.header;
    hc.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    hc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } };
    hc.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    hc.border = border;
  });
  ws.getRow(1).height = 30;
  ws.views = [{ state: 'frozen', xSplit: 4, ySplit: 1, activeCell: 'E2' }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLS.length } };
  const statusList = `"${Object.keys(STATUSES).join(',')}"`;
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    if (!cellText(row.getCell(1).value)) continue;
    COLS.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.border = border;
      cell.alignment = { vertical: 'top', wrapText: ['feedback_summary', 'remarks', 'next_action', 'role', 'key_skills', 'education_required'].includes(c.key) };
      if (c.link && cellText(cell.value)) cell.font = { color: { argb: 'FF0563C1' }, underline: true };
    });
    const sc = row.getCell(colNo('status'));
    const color = STATUSES[cellText(sc.value)]?.[1];
    sc.fill = color ? { type: 'pattern', pattern: 'solid', fgColor: { argb: color } } : { type: 'pattern', pattern: 'none' };
    sc.font = { bold: true };
    sc.dataValidation = { type: 'list', allowBlank: true, formulae: [statusList] };
    row.getCell(colNo('feedback')).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Yes,No"'] };
    row.getCell(colNo('index')).alignment = { horizontal: 'center', vertical: 'top' };
  }
  for (const name of [HIST, LISTS]) {
    const s = wb.getWorksheet(name);
    s.getRow(1).font = { bold: true };
    s.columns.forEach((col, i) => { col.width = [18, 8, 22, 28, 14, 14, 50][i] ?? 20; });
  }
  wb.getWorksheet(LISTS).getColumn(1).width = 22;
  wb.getWorksheet(LISTS).getColumn(2).width = 50;
}

async function saveWb(wb) {
  styleWb(wb);
  const lock = path.join(ROOT, '~$job-tracker.xlsx');
  if (fs.existsSync(lock)) console.warn('WARNING: job-tracker.xlsx looks open in Excel; the save may fail.');
  try {
    await wb.xlsx.writeFile(XLSX);
  } catch (e) {
    if (['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) die('job-tracker.xlsx is locked (open in Excel?). Close it and re-run the same command.');
    throw e;
  }
}

function setCell(row, key, value) {
  const c = COLS.find(x => x.key === key);
  const cell = row.getCell(colNo(key));
  const v = value === undefined || value === null ? '' : String(value);
  if (!v) { cell.value = null; return; }
  if (key === 'index') { cell.value = Number(v); return; }
  if (key === 'fit_score' && /^\d+(\.\d+)?$/.test(v)) { cell.value = Number(v); return; } // numeric so Excel can sort/filter
  if (c.link === 'url') { cell.value = /^(https?:|mailto:)/i.test(v) ? { text: v, hyperlink: v } : v; return; }
  if (c.link === 'file') { cell.value = { text: v, hyperlink: v.replace(/\//g, '\\') }; return; }
  cell.value = v;
}
const getCell = (row, key) => COLS.find(c => c.key === key)?.link === 'url'
  ? (row.getCell(colNo(key)).value?.hyperlink ?? cellText(row.getCell(colNo(key)).value))
  : cellText(row.getCell(colNo(key)).value);

function rowsOf(ws) {
  const out = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const idx = Number(cellText(row.getCell(1).value));
    if (idx) out.push({ idx, row });
  }
  return out;
}

function findRow(ws, idx) {
  const hit = rowsOf(ws).find(x => x.idx === Number(idx));
  if (!hit) die(`No tracker row with # ${idx}. Run "list" to see indices.`);
  return hit.row;
}

function jobDirs() {
  if (!fs.existsSync(JOBS)) return [];
  return fs.readdirSync(JOBS, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^\d{3,}_/.test(d.name)).map(d => d.name);
}

function rowObj(row) { return Object.fromEntries(KEYS.map(k => [k, getCell(row, k)])); }

function logHistory(wb, idx, company, role, from, to, note) {
  wb.getWorksheet(HIST).addRow([fmtStamp(now()), Number(idx), company, role, from, to, note || '']);
}

// ---- Commands
async function cmdInit() {
  const existed = fs.existsSync(XLSX);
  fs.mkdirSync(JOBS, { recursive: true });
  const wb = await loadWb();
  await saveWb(wb);
  console.log(existed ? `Tracker already existed; re-styled: ${rel(XLSX)}` : `Created ${rel(XLSX)}`);
}

async function cmdNew(flags) {
  if (!flags.company || !flags.role) die('Usage: new --company "Acme Ltd" --role "Senior QA Engineer" [--url URL] [--source LinkedIn]');
  const wb = await loadWb();
  const ws = wb.getWorksheet(SHEET);

  // Duplicate guard (same URL, or same company+role)
  if (!flags.force) {
    for (const { row } of rowsOf(ws)) {
      const o = rowObj(row);
      const sameUrl = flags.url && o.job_url && o.job_url === flags.url;
      const sameRole = slug(o.company) === slug(flags.company) && slug(o.role) === slug(flags.role);
      if (sameUrl || sameRole) die(`Possible duplicate of #${o.index} (${o.company} - ${o.role}, status ${o.status}) at ${o.job_dir}. Re-run with --force if this is a different posting.`);
    }
  }

  const fromRows = rowsOf(ws).map(x => x.idx);
  const fromDirs = jobDirs().map(n => parseInt(n, 10));
  const idx = Math.max(0, ...fromRows, ...fromDirs) + 1;
  const t = now();
  const dirName = `${pad(idx, 3)}_${dirStamp(t)}_${slug(flags.company, 30)}_${slug(flags.role, 40)}`;
  const dir = path.join(JOBS, dirName);
  fs.mkdirSync(dir, { recursive: true });

  const prefs = loadPrefs();
  const job = {
    index: idx,
    folder: rel(dir),
    created: fmtStamp(t),
    company: flags.company,
    role: flags.role,
    job_url: flags.url || '',
    source: flags.source || '',
    location: flags.location || '',
    work_mode: flags.work_mode || '',
    job_type: flags.job_type || '',
    offered_salary: flags.offered_salary || '',
    deadline: flags.deadline ? normDate(flags.deadline) : '',
    contact: flags.contact || '',
    job_ref: '', department: '', seniority: '', experience_required: '', education_required: '',
    key_skills: [], vacancies: '', fit_score: '',
    company_website: '', industry: '', company_size: '', company_hq: '', company_about: '',
    role_summary: '',
    responsibilities: [], requirements_must: [], requirements_nice: [],
    tech_stack: [], benefits: [], keywords: [],
    how_to_apply: '', application_questions: [],
    approvals: { resume_draft: '', resume_hash: '', cover_letter_draft: '', cover_letter_hash: '', docx_built: '' },
    captured_on: fmtDate(t), capture_method: flags.url ? 'link' : 'pasted',
  };
  fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify(job, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'notes.md'),
    `# #${idx} ${flags.company} - ${flags.role}\n\n## Timeline\n\n- ${fmtStamp(t)} - Folder created (status: Draft)\n\n## Contacts\n\n## Interview notes\n\n## Feedback\n`);

  const row = ws.addRow([]);
  const vals = {
    index: idx, created: fmtStamp(t), company: flags.company, role: flags.role, status: 'Draft',
    job_url: job.job_url, source: job.source, location: job.location, work_mode: job.work_mode,
    job_type: job.job_type, offered_salary: job.offered_salary, deadline: job.deadline, contact: job.contact,
    job_dir: rel(dir),
    current_salary: prefs.current_salary || '', expected_salary: prefs.expected_salary || '',
    notice_period: prefs.notice_period || '', expected_joining: prefs.expected_joining || '',
    feedback: 'No', last_updated: fmtStamp(t),
  };
  for (const [k, v] of Object.entries(vals)) setCell(row, k, v);
  logHistory(wb, idx, flags.company, flags.role, '', 'Draft', 'Created');
  await saveWb(wb);
  console.log(JSON.stringify({ index: idx, dir: rel(dir), abs: dir }, null, 2));
}

// Push static job facts from jobs/<dir>/job.json into the tracker row.
async function cmdSync(pos) {
  const idx = pos[0] || die('Usage: sync <#>');
  const wb = await loadWb();
  const ws = wb.getWorksheet(SHEET);
  const row = findRow(ws, idx);
  const dir = path.join(ROOT, getCell(row, 'job_dir'));
  const jf = path.join(dir, 'job.json');
  if (!fs.existsSync(jf)) die(`Missing ${rel(jf)}`);
  const job = JSON.parse(fs.readFileSync(jf, 'utf8'));
  const changed = [];
  for (const k of SYNC_FIELDS) {
    const v = syncValue(job, k);
    if (v && v !== getCell(row, k)) { setCell(row, k, v); changed.push(k); }
  }
  setCell(row, 'last_updated', fmtStamp(now()));
  await saveWb(wb);
  console.log(`#${idx} synced from job.json. Changed: ${changed.join(', ') || '(nothing)'}`);
}

async function cmdUpdate(pos, flags) {
  const [idx, ...pairs] = pos;
  if (!idx || !pairs.length) die('Usage: update <#> key=value [key=value ...] [--note "why"]   (keys: see "help")');
  const wb = await loadWb();
  const ws = wb.getWorksheet(SHEET);
  const row = findRow(ws, idx);
  const before = rowObj(row);
  const t = now();
  const applied = [];
  for (const p of pairs) {
    const eq = p.indexOf('=');
    if (eq < 1) die(`Bad pair "${p}" (expected key=value)`);
    const key = p.slice(0, eq).trim();
    let val = p.slice(eq + 1);
    if (!KEYS.includes(key)) die(`Unknown key "${key}". Valid: ${KEYS.filter(k => !READONLY_KEYS.includes(k)).join(', ')}`);
    if (READONLY_KEYS.includes(key) && !flags.force) die(`"${key}" is managed automatically (use --force to override).`);
    if (key === 'status') val = normStatus(val);
    if (DATE_KEYS.includes(key)) val = normDate(val);
    if (key === 'feedback') val = /^y/i.test(val) ? 'Yes' : 'No';
    const logged = `${key}${key === 'remarks' && flags.append ? '+' : ''}=${val}`;
    if (key === 'remarks' && flags.append && before.remarks) val = `${before.remarks}\n${fmtDate(t)}: ${val}`;
    setCell(row, key, val);
    applied.push(logged.replace(/\s*\n\s*/g, ' / '));
  }
  const after = rowObj(row);
  // Automatic side effects
  if (after.status !== before.status) {
    if (after.status === 'Applied' && !after.applied_on) { setCell(row, 'applied_on', fmtDate(t)); applied.push(`applied_on=${fmtDate(t)} (auto)`); }
    logHistory(wb, idx, after.company, after.role, before.status, after.status, flags.note);
  }
  if (after.feedback_summary && after.feedback_summary !== before.feedback_summary) {
    if (after.feedback !== 'Yes') { setCell(row, 'feedback', 'Yes'); applied.push('feedback=Yes (auto)'); }
    if (!after.feedback_date) { setCell(row, 'feedback_date', fmtDate(t)); applied.push(`feedback_date=${fmtDate(t)} (auto)`); }
  }
  setCell(row, 'last_updated', fmtStamp(t));
  await saveWb(wb);
  // Vacancy facts live in job.json too: keep it in step so a later `sync` doesn't undo this update.
  const jf = path.join(ROOT, after.job_dir, 'job.json');
  const final = rowObj(row);
  const mirrored = SYNC_FIELDS.filter(k => final[k] !== before[k]);
  if (mirrored.length && fs.existsSync(jf)) {
    const job = readJson(jf);
    for (const k of mirrored) {
      const v = final[k];
      job[k] = Array.isArray(job[k]) ? v.split(/\s*,\s*/).filter(Boolean)
        : k === 'fit_score' && /^\d+(\.\d+)?$/.test(v) ? Number(v) : v;
    }
    writeJson(jf, job);
  }
  // Mirror into the job's notes.md timeline
  appendTimeline(path.join(ROOT, after.job_dir, 'notes.md'), `${fmtStamp(t)} - ${applied.join('; ')}${flags.note ? ` - ${flags.note}` : ''}`);
  console.log(`#${idx} updated: ${applied.join('; ')}`);
}

// Record the user's explicit approval of a draft: real timestamp + content fingerprint in job.json,
// meta.status=approved in the draft, and a line in notes.md. `docgen build` checks these fingerprints.
async function cmdApprove(pos, flags) {
  const [idx, which] = pos;
  const kinds = { resume: 'resume', 'cover-letter': 'cover_letter', cover_letter: 'cover_letter', cover: 'cover_letter' };
  const d = DRAFTS.find(x => x.kind === kinds[String(which || '').toLowerCase()]);
  if (!idx || !d) die('Usage: approve <#> resume|cover-letter [--note "text"]   (only after the user explicitly approved that draft)');
  const dir = jobDirByIndex(idx) || die(`No job folder for #${idx}.`);
  const jf = path.join(dir, 'job.json');
  const df = path.join(dir, 'drafts', d.file);
  if (!fs.existsSync(jf)) die(`Missing ${rel(jf)}`);
  if (!fs.existsSync(df)) die(`Missing ${rel(df)}. Write the draft and show it to the user first.`);
  const job = readJson(jf);
  const doc = readJson(df);
  if (doc.type !== d.kind) die(`${rel(df)} has type "${doc.type}", expected "${d.kind}".`);
  if (d.kind === 'cover_letter') {
    const r = approvalState(dir, job, DRAFTS[0]);
    if (r.state !== 'approved') die(`Resume draft is ${r.state}. Gate 1 (resume) must be approved before the cover letter.`);
  }
  const t = fmtStamp(now());
  const hash = draftHash(doc);
  job.approvals = { ...(job.approvals || {}), [`${d.kind}_draft`]: t, [`${d.kind}_hash`]: hash };
  doc.meta = { ...(doc.meta || {}), status: 'approved' };
  writeJson(jf, job);
  writeJson(df, doc);
  appendTimeline(path.join(dir, 'notes.md'), `${t} - ${d.label} draft approved by user (fingerprint ${hash})${flags.note ? ` - ${flags.note}` : ''}`);
  const next = d.kind === 'resume' ? 'Next: gate 2, the cover letter draft.' : 'Both drafts approved. Next: docgen build for both.';
  console.log(`#${idx} ${d.label.toLowerCase()} approved at ${t} (fingerprint ${hash}). ${next}`);
}

async function cmdShow(pos) {
  const idx = pos[0] || die('Usage: show <#>');
  const wb = await loadWb();
  const o = rowObj(findRow(wb.getWorksheet(SHEET), idx));
  const w = Math.max(...COLS.map(c => c.header.length));
  for (const c of COLS) console.log(`${c.header.padEnd(w)} : ${o[c.key]}`);
}

async function cmdList(flags) {
  const wb = await loadWb();
  let rows = rowsOf(wb.getWorksheet(SHEET)).map(x => rowObj(x.row));
  if (flags.status) { const s = normStatus(flags.status); rows = rows.filter(r => r.status === s); }
  if (flags.active) rows = rows.filter(r => ACTIVE.includes(r.status));
  if (!rows.length) return console.log('(no rows)');
  console.table(rows.map(r => ({
    '#': Number(r.index), created: r.created.slice(0, 10), company: r.company, role: r.role.slice(0, 32), status: r.status,
    fit: r.fit_score, offered: r.offered_salary.slice(0, 18), applied: r.applied_on, feedback: r.feedback, next: r.next_action_date ? `${r.next_action_date} ${r.next_action}`.slice(0, 30) : '',
  })));
}

async function cmdFollowups(flags) {
  const days = Number(flags.days || 7);
  const wb = await loadWb();
  const today = fmtDate(now());
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - days);
  const cut = fmtDate(cutoff);
  const rows = rowsOf(wb.getWorksheet(SHEET)).map(x => rowObj(x.row));
  const due = rows.filter(r => r.next_action_date && /^\d{4}-\d{2}-\d{2}$/.test(r.next_action_date) && r.next_action_date <= today
    && !['Accepted', 'Declined', 'Rejected', 'Withdrawn'].includes(r.status));
  const stale = rows.filter(r => ACTIVE.includes(r.status) && r.last_updated.slice(0, 10) <= cut && !due.includes(r));
  const deadlines = rows.filter(r => ['Draft', 'Ready'].includes(r.status) && /^\d{4}-\d{2}-\d{2}$/.test(r.deadline));
  const pick = r => ({ '#': r.index, company: r.company, role: r.role.slice(0, 30), status: r.status, applied: r.applied_on, last_updated: r.last_updated, next: `${r.next_action_date} ${r.next_action}`.trim() });
  console.log(`== Next action due (on/before ${today}) ==`); due.length ? console.table(due.map(pick)) : console.log('(none)');
  console.log(`\n== Active but untouched for ${days}+ days ==`); stale.length ? console.table(stale.map(pick)) : console.log('(none)');
  console.log('\n== Not yet applied, with deadline ==');
  deadlines.length ? console.table(deadlines.map(r => ({ '#': r.index, company: r.company, role: r.role.slice(0, 30), status: r.status, deadline: r.deadline }))) : console.log('(none)');
}

async function cmdCheck() {
  const wb = await loadWb();
  const rows = rowsOf(wb.getWorksheet(SHEET)).map(x => rowObj(x.row));
  const problems = [];
  const notes = []; // informational, not errors (e.g. jobs approved before fingerprints existed)
  const dirsInSheet = new Set(rows.map(r => r.job_dir));
  for (const d of jobDirs()) if (!dirsInSheet.has(`jobs/${d}`)) problems.push(`Folder not in tracker: jobs/${d}`);
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.index)) problems.push(`Duplicate index #${r.index}`); seen.add(r.index);
    const dir = path.join(ROOT, r.job_dir);
    if (!fs.existsSync(dir)) { problems.push(`#${r.index}: folder missing ${r.job_dir}`); continue; }
    for (const f of ['job.json', 'job-post.md']) if (!fs.existsSync(path.join(dir, f))) problems.push(`#${r.index}: missing ${f}`);
    for (const k of ['resume_file', 'cover_letter_file']) if (r[k] && !fs.existsSync(path.join(ROOT, r[k]))) problems.push(`#${r.index}: ${k} points to missing file ${r[k]}`);
    if (!['Draft'].includes(r.status) && !r.resume_file) problems.push(`#${r.index}: status ${r.status} but no resume_file recorded`);
    if (['Applied', 'Screening', 'Assessment', 'Interview', 'Offer', 'Accepted'].includes(r.status) && !r.applied_on) problems.push(`#${r.index}: status ${r.status} but applied_on empty`);
    if (!STATUSES[r.status]) problems.push(`#${r.index}: invalid status "${r.status}"`);
    const jf = path.join(dir, 'job.json');
    if (!fs.existsSync(jf)) continue;
    let job;
    try { job = readJson(jf); } catch (e) { problems.push(`#${r.index}: job.json is not valid JSON (${e.message})`); continue; }
    const drift = SYNC_FIELDS.filter(k => { const v = syncValue(job, k); return v && v !== r[k]; });
    if (drift.length) problems.push(`#${r.index}: tracker differs from job.json in ${drift.map(k => `${k} ("${r[k]}" vs "${syncValue(job, k)}")`).join(', ')}. If job.json is right, run: sync ${r.index}; if the tracker is right, fix job.json.`);
    if (r.resume_file) {
      const open = DRAFTS.map(d => [d.label, approvalState(dir, job, d)]).filter(([, s]) => s.state !== 'approved');
      if (open.length) notes.push(`#${r.index}: DOCX recorded, but ${open.map(([l, s]) => `${l.toLowerCase()} draft ${s.state}`).join(', ')} (needs "approve" before any rebuild)`);
    }
  }
  if (problems.length) { console.log(problems.map(p => `- ${p}`).join('\n')); process.exitCode = 2; }
  else console.log(`OK - ${rows.length} job(s), tracker and folders consistent.`);
  if (notes.length) console.log(`\nNotes:\n${notes.map(p => `- ${p}`).join('\n')}`);
}

function help() {
  console.log(`Usage: node tools/tracker.mjs <command>

  init                               Create/re-style job-tracker.xlsx
  new --company C --role R [--url U] [--source S] [--location L] [--work-mode M]
      [--job-type T] [--offered-salary X] [--deadline D] [--contact C] [--force]
                                     Create jobs/<NNN_YYYYMMDD-HHMM_company_role>/ + tracker row (status Draft)
  sync <#>                           Copy static facts from that job's job.json into the tracker row
  approve <#> resume|cover-letter [--note "text"]
                                     Record the user's explicit approval of a draft (timestamp + fingerprint).
                                     docgen build refuses a job's DOCX until both drafts are approved and unchanged.
  update <#> key=value ... [--note "text"] [--append]
                                     Change tracker fields. --append adds to remarks instead of replacing
  show <#>                           Print one row
  list [--status S] [--active]       Table of applications
  followups [--days N]               Due next-actions, stale active applications, open deadlines
  check                              Consistency check: tracker vs jobs/ folders, job.json drift, approvals

Date values accept YYYY-MM-DD, "today", "tomorrow", "+7d" or free text.
Statuses: ${Object.keys(STATUSES).join(', ')}
Keys: ${KEYS.filter(k => !READONLY_KEYS.includes(k)).join(', ')}`);
}

const [cmd, ...rest] = process.argv.slice(2);
const { flags, pos } = parseArgs(rest);
const table = { init: cmdInit, new: () => cmdNew(flags), sync: () => cmdSync(pos), update: () => cmdUpdate(pos, flags), approve: () => cmdApprove(pos, flags), show: () => cmdShow(pos), list: () => cmdList(flags), followups: () => cmdFollowups(flags), check: cmdCheck };
if (!cmd || cmd === 'help' || !table[cmd]) help(); else await table[cmd]();
