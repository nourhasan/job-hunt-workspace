#!/usr/bin/env node
// Render any HTML file to PDF with headless Chrome/Edge.
// Usage: node tools/render-pdf.mjs <input.html> [output.pdf]
import fs from 'node:fs';
import { htmlToPdf } from './lib/chrome-pdf.mjs';

const [input, outArg] = process.argv.slice(2);
if (!input || !fs.existsSync(input)) { console.error('Usage: node tools/render-pdf.mjs <input.html> [output.pdf]'); process.exit(1); }
try {
  console.log(JSON.stringify(htmlToPdf(input, outArg || input.replace(/\.html?$/i, '.pdf'))));
} catch (e) { console.error(e.message); process.exit(1); }
