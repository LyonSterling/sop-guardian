import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractBlocks, diffPages, diffWords, diffToText } from '../src/lib/diff.js';

const page = (steps) =>
  `<ac:structured-macro ac:name="info"><ac:rich-text-body><p>Controlled document</p></ac:rich-text-body></ac:structured-macro>` +
  `<ac:adf-extension><ac:adf-node type="extension"><ac:adf-attribute key="text">SOP Guardian control panel</ac:adf-attribute></ac:adf-node></ac:adf-extension>` +
  `<h2>4. Procedure</h2><ol>${steps.map((s) => `<li><p>${s}</p></li>`).join('')}</ol>`;

test('extractBlocks drops app panels and decodes entities', () => {
  const b = extractBlocks(page(['Store at 2&ndash;8 &deg;C &amp; log it']));
  assert.deepEqual(b, ['4. Procedure', 'Store at 2–8 °C & log it']);
});

test('diffPages finds edited, added and removed steps', () => {
  const v1 = page(['Submit the BMR within 2 working days.', 'QA checks every entry.', 'Archive the record.']);
  const v2 = page(['Submit the BMR within 5 working days.', 'QA checks every entry.', 'Send an SMS alert to QA on-call within 5 minutes.']);
  const d = diffPages(v1, v2);
  assert.equal(d.changes.length, 3);
  const changed = d.changes.find((c) => c.kind === 'changed');
  assert.ok(changed, 'edited step is paired');
  assert.deepEqual(
    changed.words.filter((w) => w.op !== 'same').map((w) => `${w.op}:${w.text}`),
    ['del:2', 'add:5']
  );
  assert.ok(d.changes.some((c) => c.kind === 'added' && c.after.startsWith('Send an SMS')));
  assert.ok(d.changes.some((c) => c.kind === 'removed' && c.before === 'Archive the record.'));
  assert.match(d.summary, /1 changed/);
  assert.equal(diffToText(d).length, 3);
});

test('identical pages have no changes', () => {
  const v = page(['One.', 'Two.']);
  assert.equal(diffPages(v, v).changes.length, 0);
  assert.equal(diffPages(v, v).summary, 'No text changes');
});

test('diffWords merges runs', () => {
  assert.deepEqual(diffWords('a b c', 'a x y c'), [
    { op: 'same', text: 'a' },
    { op: 'del', text: 'b' },
    { op: 'add', text: 'x y' },
    { op: 'same', text: 'c' },
  ]);
});
