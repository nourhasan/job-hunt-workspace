// Shared helper: render an HTML file to PDF with headless Chrome/Edge and count pages.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find(p => fs.existsSync(p));
}

export function countPdfPages(file) {
  const pdf = fs.readFileSync(file, 'latin1');
  const counts = [...pdf.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/g)].map(m => Number(m[1]));
  if (counts.length) return Math.max(...counts);
  return (pdf.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
}

export function htmlToPdf(htmlFile, pdfFile) {
  const browser = findBrowser();
  if (!browser) throw new Error('No Chrome/Edge found. Set CHROME_PATH.');
  const inAbs = path.resolve(htmlFile);
  const outAbs = path.resolve(pdfFile);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'jh-pdf-'));
  if (fs.existsSync(outAbs)) fs.rmSync(outAbs);
  try {
    execFileSync(browser, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      `--user-data-dir=${profile}`, '--no-pdf-header-footer', '--run-all-compositor-stages-before-draw',
      '--virtual-time-budget=3000', `--print-to-pdf=${outAbs}`, pathToFileURL(inAbs).href,
    ], { stdio: 'pipe', timeout: 60000 });
  } catch (e) {
    if (!fs.existsSync(outAbs)) throw new Error(`Render failed: ${e.message}`);
  } finally {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  }
  if (!fs.existsSync(outAbs) || fs.statSync(outAbs).size === 0) throw new Error('PDF was not produced.');
  return { pdf: outAbs, bytes: fs.statSync(outAbs).size, pages: countPdfPages(outAbs) };
}
