#!/usr/bin/env node
// Resume / cover-letter generator. One JSON source -> Markdown preview, page check, DOCX (+ optional PDF).
//
//   node tools/docgen.mjs md    <file.json>                 Print the draft as Markdown (show this to the user)
//   node tools/docgen.mjs check <file.json>                 Render a temp preview, print page count + word count
//   node tools/docgen.mjs build <file.json> <out.docx> [--pdf] [--force]
//                                                           Write the DOCX (refuses if over the page limit / placeholders left)
//
// Approval gate: for drafts inside a job folder (jobs/NNN_.../drafts/), `build` refuses unless BOTH drafts were
// approved with `tracker.mjs approve` and neither changed since. --force does not bypass this gate.
//
// JSON schema: see templates/resume.sample.json and templates/cover-letter.sample.json.
// Layout: simple EU style, A4, single column, Calibri. The HTML preview uses the same sizes as the DOCX
// so its page count is a close estimate of Word's.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  Document, Packer, Paragraph, TextRun, ExternalHyperlink, AlignmentType, BorderStyle, LevelFormat,
} from 'docx';
import { htmlToPdf } from './lib/chrome-pdf.mjs';
import { DRAFTS, appendTimeline, approvalState, fmtStamp, jobDirOf, readJson, rel, writeJson } from './lib/jobfiles.mjs';

const LIMITS = { resume: 2, cover_letter: 1 };
const PREFERRED = { resume: 1, cover_letter: 1 };
const COVER_BODY_WORDS = [250, 400];
const CLOSING = 'Best regards,';

// ---- Shared style (points / mm). Edit here to restyle both DOCX and preview.
const S = {
  font: 'Calibri',
  grey: '595959', dark: '262626', rule: '000000', dash: 'BFBFBF',
  resume: { margin: { top: 12, bottom: 12, left: 15, right: 15 }, body: 10, line: 1.0 },
  cover_letter: { margin: { top: 20, bottom: 20, left: 22, right: 22 }, body: 11, line: 1.15 },
  name: 22, title: 12, contact: 9,
  heading: 11.5, headingBefore: 10, headingAfter: 4, ruleW: 1.5,
  entryTitle: 11, org: 10, meta: 9, entryGap: 5, bulletAfter: 1,
};
const mm2tw = mm => Math.round(mm * 56.6929);
const pt2tw = pt => Math.round(pt * 20);
const pt2hp = pt => Math.round(pt * 2);

// ---- Helpers
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Split "**bold** normal" into segments
const segs = s => String(s ?? '').split(/(\*\*[^*]+\*\*)/g).filter(Boolean)
  .map(t => (t.startsWith('**') && t.endsWith('**') ? { t: t.slice(2, -2), b: true } : { t, b: false }));
const inlineHtml = s => segs(s).map(x => (x.b ? `<b>${esc(x.t)}</b>` : esc(x.t))).join('');
const plain = s => String(s ?? '').replace(/\*\*/g, '');

function contactItem(c) {
  if (typeof c === 'object' && c) return { text: c.text, url: c.url || '' };
  const t = String(c);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return { text: t, url: `mailto:${t}` };
  if (/^(https?:\/\/|www\.|linkedin\.com|github\.com|gitlab\.com)/i.test(t)) return { text: t.replace(/^https?:\/\//, ''), url: t.startsWith('http') ? t : `https://${t}` };
  return { text: t, url: '' };
}

function load(file) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!['resume', 'cover_letter'].includes(doc.type)) throw new Error('JSON "type" must be "resume" or "cover_letter".');
  if (!doc.header?.name) throw new Error('header.name is required.');
  return doc;
}

// Unfilled template text: {{x}}, TODO/TBD, XXX, lorem ipsum, [Company] / [X] style, <Role> style.
const PLACEHOLDER = [/\{\{/, /\bTODO\b/, /\bTBD\b/, /XXX/, /lorem ipsum/i, /\[[^\]\n]{1,40}\]/, /<[A-Za-z][^>\n]{0,40}>/];
function placeholders(doc) {
  const hits = [];
  const walk = (v, p) => {
    if (typeof v === 'string' && PLACEHOLDER.some(re => re.test(v))) hits.push(`${p}: ${v.slice(0, 60)}`);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'meta' && k !== '_comment') walk(x, p ? `${p}.${k}` : k);
  };
  walk(doc, '');
  return hits;
}

function wordCount(doc) {
  const txt = [];
  const walk = v => { if (typeof v === 'string') txt.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (!['meta', 'type', '_comment', 'url'].includes(k)) walk(x); }); };
  walk(doc);
  return txt.join(' ').split(/\s+/).filter(Boolean).length;
}

const metaLine = it => [it.dates, it.location].filter(Boolean).join('  |  ');

// =====================================================================================
// Markdown preview
function toMarkdown(doc) {
  const h = doc.header;
  const out = [`# ${h.name}`];
  if (h.title) out.push(`**${h.title}**`);
  if (h.contact?.length) out.push(h.contact.map(c => contactItem(c).text).join(' | '));
  out.push('');
  if (doc.type === 'resume') {
    for (const s of doc.sections || []) {
      out.push(`## ${String(s.heading || '').toUpperCase()}`, '');
      if (s.type === 'text') out.push(s.text, '');
      if (s.type === 'bullets') out.push(...s.items.map(b => `- ${b}`), '');
      if (s.type === 'skills') out.push(...s.groups.map(g => (g.label ? `- **${g.label}:** ${g.items.join(', ')}` : `- ${g.items.join(' • ')}`)), '');
      if (s.type === 'languages') out.push(s.items.map(l => `**${l.name}** (${l.level})`).join(' • '), '');
      if (s.type === 'entries') {
        for (const it of s.items) {
          if (it.title) out.push(`**${it.title}**  `);
          const sub = [it.org, metaLine(it) && `*${metaLine(it)}*`].filter(Boolean).join(' | ');
          if (sub) out.push(sub);
          if (it.description) out.push(it.description);
          if (it.bullets?.length) out.push(...it.bullets.map(b => `- ${b}`));
          out.push('');
        }
      }
    }
  } else {
    out.push(doc.date || '', '', ...(doc.recipient || []).map((l, i, a) => (i < a.length - 1 ? `${l}  ` : l)), '');
    if (doc.subject) out.push(`**${doc.subject}**`, '');
    out.push(doc.salutation || 'Dear Hiring Team,', '');
    for (const p of doc.paragraphs || []) out.push(p, '');
    out.push(`${doc.closing || CLOSING}  `, doc.signature || h.name);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

// =====================================================================================
// HTML preview (mirrors the DOCX layout; used for page counting and optional PDF)
function toHtml(doc) {
  const k = doc.type;
  const st = S[k];
  const m = st.margin;
  const lh = (1.22 * st.line).toFixed(2);
  const h = doc.header;
  const contact = (h.contact || []).map(c => { const x = contactItem(c); return x.url ? `<a href="${esc(x.url)}">${esc(x.text)}</a>` : esc(x.text); }).join('<span class="sep">|</span>');
  const head = `<header><div class="name">${esc(h.name)}</div>${h.title ? `<div class="title">${esc(h.title)}</div>` : ''}${contact ? `<div class="contact">${contact}</div>` : ''}</header>`;
  let body = '';
  if (k === 'resume') {
    for (const s of doc.sections || []) {
      body += `<h2>${esc(s.heading)}</h2>`;
      if (s.type === 'text') body += `<p>${inlineHtml(s.text)}</p>`;
      if (s.type === 'bullets') body += `<ul>${s.items.map(b => `<li>${inlineHtml(b)}</li>`).join('')}</ul>`;
      if (s.type === 'skills') body += s.groups.map(g => `<p class="skill">${g.label ? `<b>${esc(g.label)}:</b> ${esc(g.items.join(', '))}` : esc(g.items.join(' • '))}</p>`).join('');
      if (s.type === 'languages') body += `<p>${s.items.map(l => `<b>${esc(l.name)}</b> (${esc(l.level)})`).join('<span class="sep">•</span>')}</p>`;
      if (s.type === 'entries') {
        s.items.forEach((it, i) => {
          body += `<div class="entry${i ? ' dashed' : ''}">`;
          if (it.title) body += `<div class="etitle">${esc(it.title)}</div>`;
          if (it.org || metaLine(it)) body += `<div class="sub">${it.org ? `<span class="org">${esc(it.org)}</span>` : ''}${it.org && metaLine(it) ? '<span class="sep">|</span>' : ''}<span class="meta">${esc(metaLine(it))}</span></div>`;
          if (it.description) body += `<p>${inlineHtml(it.description)}</p>`;
          if (it.bullets?.length) body += `<ul>${it.bullets.map(b => `<li>${inlineHtml(b)}</li>`).join('')}</ul>`;
          body += '</div>';
        });
      }
    }
  } else {
    body += `<p class="gap">${esc(doc.date || '')}</p>`;
    body += `<p class="gap">${(doc.recipient || []).map(esc).join('<br>')}</p>`;
    if (doc.subject) body += `<p class="gap"><b>${esc(doc.subject)}</b></p>`;
    body += `<p class="para">${esc(doc.salutation || 'Dear Hiring Team,')}</p>`;
    body += (doc.paragraphs || []).map(p => `<p class="para">${inlineHtml(p)}</p>`).join('');
    body += `<p class="sign">${esc(doc.closing || CLOSING)}<br>${esc(doc.signature || h.name)}</p>`;
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(h.name)}</title><style>
@page { size: A4; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: ${S.font}, Carlito, Arial, sans-serif; font-size: ${st.body}pt; line-height: ${lh}; color: #${S.dark}; }
a { color: inherit; text-decoration: none; }
p { margin: 0; }
.name { font-size: ${S.name}pt; font-weight: 700; line-height: 1.1; color: #000; }
.title { font-size: ${S.title}pt; font-weight: 700; color: #${S.grey}; margin-top: 1pt; }
.contact { font-size: ${S.contact}pt; margin-top: 3pt; ${k === 'cover_letter' ? `border-bottom: ${S.ruleW}pt solid #${S.rule}; padding-bottom: 4pt; margin-bottom: 14pt;` : ''} }
.sep { padding: 0 6pt; color: #${S.grey}; }
h2 { font-size: ${S.heading}pt; text-transform: uppercase; font-weight: 700; color: #000; margin: ${S.headingBefore}pt 0 ${S.headingAfter}pt; padding-bottom: 1pt; border-bottom: ${S.ruleW}pt solid #${S.rule}; line-height: 1.2; break-after: avoid; }
.entry { margin-bottom: ${S.entryGap}pt; break-inside: avoid; }
.entry.dashed { border-top: 0.5pt dashed #${S.dash}; padding-top: 3pt; }
.etitle { font-size: ${S.entryTitle}pt; }
.org { font-size: ${S.org}pt; font-weight: 700; color: #${S.grey}; }
.meta { font-size: ${S.meta}pt; color: #${S.grey}; }
ul { margin: 1pt 0 0; padding-left: 12pt; }
li { margin-bottom: ${S.bulletAfter}pt; padding-left: 2pt; }
.skill { margin-bottom: 1pt; }
.gap { margin-bottom: 11pt; }
.para { margin-bottom: 8pt; }
.sign { margin-top: 14pt; }
</style></head><body>${head}${body}</body></html>`;
}

// =====================================================================================
// DOCX
function runs(text, opts = {}) {
  return segs(text).map(x => new TextRun({ text: x.t, bold: x.b || opts.bold, color: opts.color, size: opts.size ? pt2hp(opts.size) : undefined, font: S.font }));
}

function headerParas(doc) {
  const h = doc.header;
  const out = [new Paragraph({ children: [new TextRun({ text: h.name, bold: true, size: pt2hp(S.name), color: '000000', font: S.font })] })];
  if (h.title) out.push(new Paragraph({ spacing: { before: 20 }, children: [new TextRun({ text: h.title, bold: true, size: pt2hp(S.title), color: S.grey, font: S.font })] }));
  if (h.contact?.length) {
    const kids = [];
    h.contact.forEach((c, i) => {
      const x = contactItem(c);
      if (i) kids.push(new TextRun({ text: '   |   ', color: S.grey, size: pt2hp(S.contact), font: S.font }));
      const r = new TextRun({ text: x.text, size: pt2hp(S.contact), color: S.dark, font: S.font });
      kids.push(x.url ? new ExternalHyperlink({ link: x.url, children: [r] }) : r);
    });
    const cover = doc.type === 'cover_letter';
    out.push(new Paragraph({
      spacing: { before: 60, after: cover ? pt2tw(14) : 0 },
      border: cover ? { bottom: { style: BorderStyle.SINGLE, size: S.ruleW * 8, color: S.rule, space: 4 } } : undefined,
      children: kids,
    }));
  }
  return out;
}

function sectionHeading(text) {
  return new Paragraph({
    keepNext: true,
    spacing: { before: pt2tw(S.headingBefore), after: pt2tw(S.headingAfter) },
    border: { bottom: { style: BorderStyle.SINGLE, size: S.ruleW * 8, color: S.rule, space: 1 } },
    children: [new TextRun({ text: String(text).toUpperCase(), bold: true, size: pt2hp(S.heading), color: '000000', font: S.font })],
  });
}

const bullet = text => new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: { after: pt2tw(S.bulletAfter) }, children: runs(text) });

function resumeBody(doc) {
  const out = [];
  for (const s of doc.sections || []) {
    out.push(sectionHeading(s.heading || ''));
    if (s.type === 'text') out.push(new Paragraph({ children: runs(s.text) }));
    if (s.type === 'bullets') s.items.forEach(b => out.push(bullet(b)));
    if (s.type === 'skills') s.groups.forEach(g => out.push(new Paragraph({
      spacing: { after: 20 },
      children: g.label ? [new TextRun({ text: `${g.label}: `, bold: true, font: S.font }), new TextRun({ text: g.items.join(', '), font: S.font })]
        : [new TextRun({ text: g.items.join('  •  '), font: S.font })],
    })));
    if (s.type === 'languages') {
      const kids = [];
      s.items.forEach((l, i) => {
        if (i) kids.push(new TextRun({ text: '    •    ', color: S.grey, font: S.font }));
        kids.push(new TextRun({ text: l.name, bold: true, font: S.font }), new TextRun({ text: ` (${l.level})`, font: S.font }));
      });
      out.push(new Paragraph({ children: kids }));
    }
    if (s.type === 'entries') {
      s.items.forEach((it, i) => {
        const first = [];
        const dashed = i ? { top: { style: BorderStyle.DASHED, size: 4, color: S.dash, space: 3 } } : undefined;
        const lines = [];
        if (it.title) lines.push({ children: [new TextRun({ text: it.title, size: pt2hp(S.entryTitle), font: S.font })] });
        if (it.org || metaLine(it)) {
          const kids = [];
          if (it.org) kids.push(new TextRun({ text: it.org, bold: true, size: pt2hp(S.org), color: S.grey, font: S.font }));
          if (it.org && metaLine(it)) kids.push(new TextRun({ text: '   |   ', size: pt2hp(S.meta), color: S.grey, font: S.font }));
          if (metaLine(it)) kids.push(new TextRun({ text: metaLine(it), size: pt2hp(S.meta), color: S.grey, font: S.font }));
          lines.push({ children: kids });
        }
        lines.forEach((ln, j) => first.push(new Paragraph({
          ...ln, keepNext: true, keepLines: true,
          spacing: { before: j === 0 && i ? pt2tw(S.entryGap) : 0 },
          border: j === 0 ? dashed : undefined,
        })));
        out.push(...first);
        if (it.description) out.push(new Paragraph({ keepNext: !!it.bullets?.length, spacing: { before: 20 }, children: runs(it.description) }));
        (it.bullets || []).forEach(b => out.push(bullet(b)));
        
      });
    }
  }
  return out;
}

function coverBody(doc) {
  const after = pt2tw(8);
  const out = [];
  out.push(new Paragraph({ spacing: { after: pt2tw(11) }, children: runs(doc.date || '') }));
  const rec = doc.recipient || [];
  rec.forEach((l, i) => out.push(new Paragraph({ spacing: { after: i === rec.length - 1 ? pt2tw(11) : 0 }, children: runs(l) })));
  if (doc.subject) out.push(new Paragraph({ spacing: { after: pt2tw(11) }, children: runs(doc.subject, { bold: true }) }));
  out.push(new Paragraph({ spacing: { after }, children: runs(doc.salutation || 'Dear Hiring Team,') }));
  (doc.paragraphs || []).forEach(p => out.push(new Paragraph({ spacing: { after }, children: runs(p) })));
  out.push(new Paragraph({ spacing: { before: pt2tw(14) }, children: runs(doc.closing || CLOSING) }));
  out.push(new Paragraph({ children: runs(doc.signature || doc.header.name) }));
  return out;
}

async function toDocx(doc) {
  const st = S[doc.type];
  const m = st.margin;
  const d = new Document({
    creator: doc.header.name,
    title: `${doc.header.name} - ${doc.type === 'resume' ? 'CV' : 'Cover Letter'}`,
    styles: { default: { document: { run: { font: S.font, size: pt2hp(st.body), color: S.dark }, paragraph: { spacing: { after: 0, line: Math.round(240 * st.line) } } } } },
    numbering: {
      config: [{
        reference: 'bullets',
        levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 284, hanging: 200 } } } }],
      }],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: mm2tw(m.top), bottom: mm2tw(m.bottom), left: mm2tw(m.left), right: mm2tw(m.right) } } },
      children: [...headerParas(doc), ...(doc.type === 'resume' ? resumeBody(doc) : coverBody(doc))],
    }],
  });
  return Packer.toBuffer(d);
}

// =====================================================================================
function preview(doc, pdfOut) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-doc-'));
  const html = path.join(tmp, 'preview.html');
  fs.writeFileSync(html, toHtml(doc));
  const res = htmlToPdf(html, pdfOut || path.join(tmp, 'preview.pdf'));
  fs.rmSync(tmp, { recursive: true, force: true });
  return res;
}

// Job-folder context of a draft: approval state of both drafts + consistency warnings. null outside jobs/.
function jobContext(file, doc) {
  const dir = jobDirOf(file);
  if (!dir) return null;
  const jf = path.join(dir, 'job.json');
  const job = fs.existsSync(jf) ? readJson(jf) : {};
  const own = DRAFTS.find(d => d.kind === doc.type);
  const isDraft = path.relative(path.join(dir, 'drafts', own.file), path.resolve(file)) === '';
  const states = Object.fromEntries(DRAFTS.map(d => [d.kind, approvalState(dir, job, d)]));
  const warnings = [];
  const other = DRAFTS.find(d => d.kind !== doc.type);
  const otherFile = path.join(dir, 'drafts', other.file);
  if (fs.existsSync(otherFile) && JSON.stringify(readJson(otherFile).header) !== JSON.stringify(doc.header)) {
    warnings.push(`header differs from drafts/${other.file}; resume and cover letter should share one header`);
  }
  return { dir, jf, job, own, isDraft, states, warnings };
}

function report(doc, pages, ctx) {
  const lim = LIMITS[doc.type];
  const pref = PREFERRED[doc.type];
  let verdict = pages > lim ? `OVER LIMIT (max ${lim})` : pages > pref ? `OK (limit ${lim}; ${pref} preferred - consider trimming)` : 'OK';
  const r = { type: doc.type, pages_estimate: pages, words: wordCount(doc) };
  if (doc.type === 'cover_letter') {
    r.body_words = (doc.paragraphs || []).join(' ').split(/\s+/).filter(Boolean).length;
    const [lo, hi] = COVER_BODY_WORDS;
    if (r.body_words < lo || r.body_words > hi) verdict += ` - body is ${r.body_words} words, target ${lo}-${hi}`;
  }
  r.verdict = verdict;
  r.placeholders = placeholders(doc);
  if (ctx) {
    r.approval = Object.fromEntries(DRAFTS.map(d => [d.kind, ctx.states[d.kind].state]));
    if (ctx.warnings.length) r.warnings = ctx.warnings;
  }
  return r;
}

// Hard rule: no DOCX for a job until both drafts are approved (and unchanged since approval).
function assertApproved(ctx) {
  if (!ctx.isDraft) throw new Error(`Build job documents from drafts/${ctx.own.file} in the job folder.`);
  const open = DRAFTS.filter(d => ctx.states[d.kind].state !== 'approved');
  if (!open.length) return;
  const idx = parseInt(path.basename(ctx.dir), 10);
  const why = open.map(d => `  - ${d.label}: ${ctx.states[d.kind].state}`).join('\n');
  throw new Error(`Not building: both drafts must be approved by the user first.\n${why}\n`
    + `Show the draft, wait for the user's explicit approval, then run: node tools/tracker.mjs approve ${idx} resume|cover-letter`);
}

const [cmd, file, out, ...rest] = process.argv.slice(2);
const flag = f => rest.includes(f) || out === f;
try {
  if (!cmd || !file) throw new Error('Usage: docgen.mjs md|check <file.json>  |  docgen.mjs build <file.json> <out.docx> [--pdf] [--force]');
  const doc = load(file);
  const ctx = jobContext(file, doc);
  if (cmd === 'md') {
    console.log(toMarkdown(doc));
  } else if (cmd === 'check') {
    const { pages } = preview(doc);
    console.log(JSON.stringify(report(doc, pages, ctx), null, 2));
  } else if (cmd === 'build') {
    if (!out || !out.toLowerCase().endsWith('.docx')) throw new Error('build needs an output path ending in .docx');
    if (ctx) assertApproved(ctx);
    const ph = placeholders(doc);
    if (ph.length && !flag('--force')) throw new Error(`Placeholders left:\n  ${ph.join('\n  ')}`);
    const pdfPath = flag('--pdf') ? out.replace(/\.docx$/i, '.pdf') : null;
    const { pages } = preview(doc, pdfPath);
    if (pages > LIMITS[doc.type] && !flag('--force')) throw new Error(`Estimated ${pages} pages; limit for ${doc.type} is ${LIMITS[doc.type]}. Trim the content (and re-approve) first.`);
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    const buf = await toDocx(doc);
    try { fs.writeFileSync(out, buf); } catch (e) {
      if (['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw new Error(`${out} is locked (open in Word?). Close it and re-run the same command.`);
      throw e;
    }
    if (ctx) {
      const t = fmtStamp(new Date());
      ctx.job.approvals = { ...(ctx.job.approvals || {}), docx_built: t };
      writeJson(ctx.jf, ctx.job);
      appendTimeline(path.join(ctx.dir, 'notes.md'), `${t} - DOCX built: ${rel(path.resolve(out))}${pdfPath ? ' (+ PDF)' : ''}`);
    }
    console.log(JSON.stringify({ docx: path.resolve(out), pdf: pdfPath ? path.resolve(pdfPath) : null, ...report(doc, pages, ctx) }, null, 2));
  } else throw new Error(`Unknown command "${cmd}"`);
} catch (e) {
  console.error(`ERROR: ${e.message}`);
  process.exit(1);
}
