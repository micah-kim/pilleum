/**
 * pnpm check:content: look over every post before you build.
 * Exits with 1 if anything would break the build or a published page.
 */
import path from 'node:path';
import { styleText } from 'node:util';
import { contentRoot } from '../src/lib/content-root.ts';
import { checkContent, createStore } from '../src/lib/store/index.ts';
import { site } from '../src/site.config.ts';

const store = createStore({ root: contentRoot(), images: site.images });
const reports = await checkContent(store);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

let errors = 0;
let warnings = 0;
for (const report of reports) {
  if (report.errors.length === 0 && report.warnings.length === 0) continue;
  const absolute = path.join(store.root, report.file);
  const relative = path.relative(process.cwd(), absolute);
  const file = relative.startsWith('..') ? absolute : relative;
  console.log(`\n${file}${report.draft ? styleText('dim', ' (draft)') : ''}`);
  for (const error of report.errors) console.log(`  ${styleText('red', 'error')}    ${error}`);
  for (const warning of report.warnings) {
    console.log(`  ${styleText('yellow', 'warning')}  ${warning}`);
  }
  errors += report.errors.length;
  warnings += report.warnings.length;
}

const posts = reports.filter(
  (report) => !report.warnings.includes('Not a post folder, so it’s ignored'),
);
const summary = `${plural(posts.length, 'post')} checked: ${plural(errors, 'error')}, ${plural(warnings, 'warning')}.`;
console.log(`\n${errors > 0 ? summary : styleText('dim', summary)}`);
process.exitCode = errors > 0 ? 1 : 0;
