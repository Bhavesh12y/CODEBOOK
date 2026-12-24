// Every table-of-contents heading (docsContent.ts) and search result anchor
// (searchIndex.ts) must exist as an element id on its page (DocPage.tsx).
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const page = read('pages/DocPage.tsx');
const content = read('data/docsContent.ts');
const search = read('data/searchIndex.ts');

// Split DocPage into its `case 'id':` blocks.
const blocks = {};
const caseRe = /case '([a-z-]+)':/g;
const marks = [...page.matchAll(caseRe)].map((m) => ({ id: m[1], at: m.index }));
marks.forEach((m, i) => { blocks[m.id] = page.slice(m.at, marks[i + 1]?.at ?? page.length); });
const idsIn = (block) => new Set([...block.matchAll(/\bid="([a-z0-9-]+)"/g)].map((m) => m[1]));

const problems = [];
for (const sec of content.split(/\n  \{\n    id: '/).slice(1)) {
  const sectionId = sec.slice(0, sec.indexOf("'"));
  const block = blocks[sectionId];
  if (!block) { problems.push(`section ${sectionId}: no case in DocPage`); continue; }
  const ids = idsIn(block);
  for (const m of sec.matchAll(/\{ id: '([a-z0-9-]+)', title/g)) {
    if (!ids.has(m[1])) problems.push(`section ${sectionId}: heading #${m[1]} missing on the page`);
  }
}
for (const m of search.matchAll(/sectionId: '([a-z-]+)', anchor: '([a-z0-9-]+)'/g)) {
  const block = blocks[m[1]];
  if (!block || !idsIn(block).has(m[2])) problems.push(`search: #/docs/${m[1]}#${m[2]} does not exist`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`headings ok (${Object.keys(blocks).length} pages)`);
