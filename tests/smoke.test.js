// jsdom smoke test: klikt door de echte app en controleert localStorage.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import * as L from '../logic.js';
import { account, plan, state, tx } from './helpers.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const today = L.iso(new Date()), month = L.monthOf(today), next = L.shiftMonth(month, 1);
const open = [];
test.afterEach(() => { while (open.length) open.pop().close(); });
const wait = () => new Promise((r) => setTimeout(r, 40));

// De modules houden hun toestand vast, dus elke start krijgt een verse kopie.
async function boot(preload) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'budget-'));
  for (const f of fs.readdirSync(root)) if (/\.js$|^package\.json$|^vendor$/.test(f)) fs.cpSync(path.join(root, f), path.join(dir, f), { recursive: true });
  const w = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script.*<\/script>/, ''), { url: 'http://localhost/budget/', pretendToBeVisual: true }).window;
  open.push(w);
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  if (preload) w.localStorage.setItem('budget-v2', JSON.stringify(preload));
  const put = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  for (const k of ['document', 'localStorage', 'location', 'navigator']) put(k, w[k]);
  put('window', w); put('matchMedia', () => ({ matches: false })); put('scrollTo', () => {});
  put('addEventListener', w.addEventListener.bind(w)); put('removeEventListener', w.removeEventListener.bind(w));
  put('requestAnimationFrame', (f) => setTimeout(f, 0)); put('cancelAnimationFrame', clearTimeout);
  const real = globalThis.setInterval; put('setInterval', (...a) => { const t = real(...a); t.unref(); return t; });
  await import(pathToFileURL(path.join(dir, 'main.js')).href);
  fs.rmSync(dir, { recursive: true });
  await wait();
  put('setInterval', real);
  const scope = () => [...w.document.querySelectorAll('dialog[open]')].pop() || w.document.body;
  return {
    text: () => scope().textContent,
    state: () => JSON.parse(w.localStorage.getItem('budget-v2')),
    async click(label) {
      const all = [...scope().querySelectorAll('button')], el = all.find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label) || all.find((b) => b.textContent.startsWith(label));
      assert.ok(el, 'knop ontbreekt: ' + label); el.click(); await wait();
    },
    async fill(label, value) {
      const f = [...scope().querySelectorAll('label.field')].find((x) => x.textContent.startsWith(label));
      assert.ok(f, 'veld ontbreekt: ' + label); const i = f.querySelector('input,select'); i.value = value;
      i.dispatchEvent(new w.Event(i.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); await wait();
    },
  };
}

test('lege start toont het welkomstscherm', async () => {
  const a = await boot();
  assert.match(a.text(), /Beginnen/);
});

test('uitgave noteren via de toetsen komt in de opslag', async () => {
  const a = await boot(state({ plan: [plan('income', 100000)], lastBackup: today, since: today }));
  await a.click('Noteren');
  for (const k of ['1', '2', 'Komma', '5']) await a.click(k);
  await a.fill('Omschrijving', 'Boek');
  await a.click('Bewaar');
  const [t] = a.state().tx;
  assert.deepStrictEqual([t.kind, t.cents, t.note, t.date], ['out', 1250, 'Boek', today]);
});

test('in de app: gestopte kost aanpassen laat ze gestopt', async () => {
  const huur = { ...plan('cost', 60000), name: 'Huur' };
  huur.versions[0].from = L.shiftMonth(month, -3);
  L.endPlan(huur, next);
  const a = await boot(state({ plan: [huur], lastBackup: today }));
  await a.click('Plan'); await a.click('Huur');
  await a.fill('Bedrag per maand', '620');
  await a.click('Bewaar');
  assert.strictEqual(L.monthPlan(a.state(), month).cost, 62000);
  assert.strictEqual(L.monthPlan(a.state(), next).cost, 0);
});

test('in de app: geld verplaatsen naar Cash laat het vermogen gelijk', async () => {
  const S = state({ accounts: [account('zicht', 100000, today), account('cash', null)], lastBackup: today });
  S.accounts[0].checks[0].at = '2000-01-01T00:00:00.000Z';
  const a = await boot(S);
  await a.click('Plan'); await a.click('Geld verplaatsen');
  await a.fill('Bedrag', '200');
  await a.click('Verplaats');
  assert.strictEqual(a.state().tx.length, 1);
  assert.strictEqual(L.netWorth(a.state(), today), 100000);
});

test('in de app: jaarkost toevoegen en betalen laat het weekbedrag gelijk', async () => {
  const S = state({ plan: [plan('income', 100000)], lastBackup: today, since: today });
  S.yearly = [{ id: 'y', name: 'Verzekering', versions: [{ from: month, cents: 12000, due: today, repeat: true }] }];
  const a = await boot(S), before = L.weekStatus(S, today).left;
  assert.match(a.text(), /Verzekering: is de/);
  await a.click('Klopt');
  assert.strictEqual(a.state().tx[0].yearId, 'y');
  assert.strictEqual(L.weekStatus(a.state(), today).left, before);
  await a.click('Plan'); await a.click('Verzekering');
  assert.match(a.text(), /Staat opzij/);
});

test('in de app: jaaroverzicht toont een losse terugbetaling', async () => {
  const S = state({ lastBackup: today });
  S.tx = [tx('out', 10000, today, { catId: S.cats[0].id }), tx('refund', 4000, today)];
  const a = await boot(S);
  await a.click('Uitgaven'); await a.click('Jaaroverzicht');
  assert.match(a.text(), /Meer terugbetaald dan uitgegeven/);
  assert.match(a.text(), /100% van het jaar/);
});
