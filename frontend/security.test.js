import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { writeFileSync } from 'node:fs';
const dom = new JSDOM('<!doctype html><div id="note"></div>', { runScripts: 'dangerously', url: 'http://localhost' });
globalThis.window = dom.window;
const { sanitizeContent } = await import('./src/sanitize.js');
const payload = '<b onclick="window.xss=1">bold</b><i style="color:red">italic</i><img src=x onerror="window.xss=1"><script>window.xss=1</script><u>underline</u>';
test('baseline: original HTML sink executes an event handler; fixed sink removes it', () => {
  const note = dom.window.document.getElementById('note');
  note.innerHTML = payload;
  note.querySelector('img').dispatchEvent(new dom.window.Event('error'));
  assert.equal(dom.window.xss, 1);
  dom.window.xss = 0;
  const cleaned = sanitizeContent(payload);
  note.innerHTML = cleaned;
  assert.equal(cleaned, '<b>bold</b><i>italic</i>underline');
  note.querySelector('b').click();
  assert.equal(dom.window.xss, 0);
  writeFileSync(new URL('../docs/xss-evidence.json', import.meta.url), JSON.stringify({
    engine: 'jsdom + DOMPurify, not a browser screenshot', payload,
    before: { eventHandlerExecuted: true }, after: { html: cleaned, eventHandlerExecuted: false },
  }, null, 2) + '\n');
});
test('strip SVG, MathML, javascript links, iframe and all attributes', () => {
  for (const input of [
    '<svg onload="alert(1)"><circle /></svg>', '<math><mtext>x</mtext></math>',
    '<a href="javascript:alert(1)">link</a>', '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<b data-x="1" title="x" style="color:red" onmouseover="alert(1)">safe</b>',
    '<form><input name="__proto__"></form>',
  ]) {
    const note = dom.window.document.createElement('div');
    note.innerHTML = sanitizeContent(input);
    for (const element of note.querySelectorAll('*')) {
      assert.ok(['B', 'I'].includes(element.tagName));
      assert.equal(element.attributes.length, 0);
    }
  }
});
test('preserve allowed formatting and plain text', () => {
  assert.equal(sanitizeContent('<b>Salut <i>lume</i></b>'), '<b>Salut <i>lume</i></b>');
  assert.equal(sanitizeContent('Text simplu'), 'Text simplu');
});
