import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = resolve(root, 'data/rag/sources.json');
const indexPath = resolve(root, 'data/rag/index.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const chunks = [];

function cleanPage(text) {
  return text
    .replace(/-\s*\n\s*(?=\p{Ll})/gu, '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/[\t ]+/g, ' ').trim())
    .filter((line) => line && !/^AICCRA TRAINING MATERIAL\s*\|/i.test(line) && !/^Climate Risk Management in Agricultural and Livestock Extension/i.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitPage(text, maxChars = 1200) {
  const paragraphs = text.split(/\n\s*\n/).map((part) => part.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const output = [];
  let current = '';
  for (const paragraph of paragraphs) {
    let remaining = paragraph;
    while (remaining.length > maxChars) {
      let cut = remaining.lastIndexOf('. ', maxChars);
      if (cut < maxChars * 0.55) cut = remaining.lastIndexOf(' ', maxChars);
      if (cut < 1) cut = maxChars;
      const piece = remaining.slice(0, cut + (remaining[cut] === '.' ? 1 : 0)).trim();
      if (piece) {
        if (current) output.push(current);
        output.push(piece);
      }
      remaining = remaining.slice(cut + (remaining[cut] === '.' ? 1 : 0)).trim();
      current = '';
    }
    if (!remaining) continue;
    if (current && current.length + remaining.length + 1 > maxChars) {
      output.push(current);
      current = remaining;
    } else {
      current = current ? `${current} ${remaining}` : remaining;
    }
  }
  if (current) output.push(current);
  return output;
}

for (const source of manifest.sources) {
  const pdfPath = resolve(root, 'data/rag', source.file);
  const extracted = execFileSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const pages = extracted.split('\f');
  let chunkNumber = 0;
  pages.forEach((page, pageIndex) => {
    const cleaned = cleanPage(page);
    if (!cleaned || cleaned.length < 80) return;
    for (const text of splitPage(cleaned)) {
      if (text.length < 80) continue;
      chunks.push({ id: `${source.id}-${pageIndex + 1}-${++chunkNumber}`, sourceId: source.id, page: pageIndex + 1, text });
    }
  });
}

const index = {
  version: 1,
  builtAt: new Date().toISOString(),
  extraction: 'pdftotext -layout; page-level source references preserved',
  sources: manifest.sources,
  notIndexed: manifest.notIndexed,
  chunks,
};
await writeFile(indexPath, `${JSON.stringify(index)}\n`);
process.stdout.write(`Indexed ${chunks.length} page-referenced passages from ${manifest.sources.length} licensed documents.\n`);
