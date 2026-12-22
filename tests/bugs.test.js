// Bewijs van gevonden rekenfouten. Elke test beschrijft het juiste gedrag en faalt zolang de fout er is.
import test from 'node:test';
import assert from 'node:assert';
import * as L from '../logic.js';
import * as M from '../migrate.js';
import { NOW, TODAY, account, old, plan, state, tx } from './helpers.js';

test('BUG 1: een stopgezette kost komt niet terug als je het bedrag van deze maand aanpast', () => {
  const huur = plan('cost', 60000);
  L.endPlan(huur, '2027-01');
  assert.strictEqual(L.versionAt(huur, '2027-01'), null, 'eerst echt gestopt');
  L.setVersion(huur, '2026-12', { cents: 62000, day: 1, acc: 'zicht', est: false });
  assert.strictEqual(L.monthPlan(state({ plan: [huur] }), '2026-12').cost, 62000);
  assert.strictEqual(L.monthPlan(state({ plan: [huur] }), '2027-01').cost, 0, 'januari blijft gestopt');
});

test('BUG 2a: geld verplaatsen naar een rekening zonder saldo verandert je vermogen niet', () => {
  const S = state({ accounts: [account('zicht', 100000), account('cash', null)] });
  const before = L.netWorth(S, TODAY);
  S.tx.push(tx('move', 20000, '2026-12-15', { toAcc: 'cash' }));
  assert.strictEqual(L.netWorth(S, TODAY), before);
});

test('BUG 2b: sparen naar een rekening zonder saldo verandert je vermogen niet', () => {
  const S = state({ accounts: [account('zicht', 100000), account('spaar', null)], goals: [{ id: 'g', name: 'Reis', target: 0, acc: 'spaar' }] });
  const before = L.netWorth(S, TODAY);
  S.tx.push(tx('save', 20000, '2026-12-15', { goalId: 'g', toAcc: 'spaar' }));
  assert.strictEqual(L.netWorth(S, TODAY), before);
});

test('BUG 2c: uitlenen via een rekening zonder saldo maakt je niet rijker', () => {
  const S = state({ accounts: [account('zicht', null)], loans: [{ id: 'l', dir: 'lent', name: 'Sam' }] });
  const before = L.netWorth(S, TODAY);
  S.tx.push(tx('loan', 5000, '2026-12-15', { loanId: 'l', flow: 'out' }));
  assert.strictEqual(L.netWorth(S, TODAY), before);
});

test('BUG 3a: het maandtekort telt de uitgaven van deze week mee', () => {
  const S = state({ plan: [plan('income', 10000)], tx: [tx('out', 12000, '2026-12-02'), tx('out', 5000, '2026-12-09')] });
  assert.strictEqual(L.weekStatus(S, '2026-12-10').short, 7000, '100 binnen, 170 uit');
});

test('BUG 3b: een week die het hele maandbudget overschrijdt is meteen een tekort', () => {
  const S = state({ plan: [plan('income', 10000)], tx: [tx('out', 12000, '2026-12-02')] });
  assert.strictEqual(L.weekStatus(S, '2026-12-03').short, 2000, '100 binnen, 120 uit');
});

test('BUG 4: import telt een abonnement niet mee als de oude app het deze maand niet boekte', () => {
  // Op 20 december toegevoegd met dag 5: de oude app boekte het pas vanaf januari.
  const d = old({ recurring: [{ id: 'r', name: 'Netflix', amount: 15, day: 5 }] });
  const S = M.convert(d, M.questions(d, TODAY), TODAY, NOW).state;
  assert.strictEqual(L.monthPlan(S, '2027-01').cost, 1500, 'januari wel');
  assert.strictEqual(L.monthPlan(S, '2026-12').cost, 0, 'december niet');
});

test('BUG 5: de categorieen van het jaaroverzicht tellen op tot het totaal', () => {
  const S = state();
  S.tx = [tx('out', 10000, '2026-12-02', { catId: S.cats[0].id }), tx('refund', 4000, '2026-12-09')];
  const y = L.yearOverview(S, '2026', TODAY);
  assert.strictEqual(y.total, 6000);
  assert.strictEqual(y.cats.reduce((s, r) => s + r.spent, 0), y.total);
});

test('BUG 6: een maand zonder uitgaven telt mee in het gemiddelde als je de app al gebruikte', () => {
  const S = state({ tx: [tx('out', 3000, '2026-12-02'), tx('out', 10000, '2027-02-02')] });
  assert.strictEqual(L.yearOverview(S, '2027', '2027-02-20').average, 5000, '100 euro over januari en februari');
});

test('BUG 7: 0.500 is geen 500 euro', () => {
  assert.notStrictEqual(L.parseAmount('0.500'), 50000);
});

test('BUG 8: bijwerken na een pauze verdeelt precies het ingevulde bedrag', () => {
  const list = L.spreadCatchUp(30, '2027-05-14', '2027-06-28', {});
  assert.strictEqual(list.reduce((s, t) => s + t.cents, 0), 30);
});
