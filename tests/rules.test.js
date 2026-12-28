// Unit tests voor de rekenregels in logic.js en migrate.js. Deze horen altijd te slagen.
import test from 'node:test';
import assert from 'node:assert';
import * as L from '../logic.js';
import * as M from '../migrate.js';
import { NOW, TODAY, account, old, plan, state, tx } from './helpers.js';

const convert = (d, change = (q) => q) => M.convert(d, change(M.questions(d, TODAY)), TODAY, NOW);

test('parseAmount: komma, punt, duizendtallen en onzin', () => {
  for (const [text, cents] of [['12,5', 1250], ['12.50', 1250], ['1.250', 125000], ['1.250,50', 125050], ['-5', -500], ['', null], ['abc', null], ['1,234', null]]) assert.strictEqual(L.parseAmount(text), cents, text);
});

test('datums: schrikkeljaar, jaarwissel en zomeruur', () => {
  assert.strictEqual(L.daysIn('2028-02'), 29);
  assert.strictEqual(L.shiftMonth('2026-12', 1), '2027-01');
  assert.strictEqual(L.shiftDay('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(L.daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.strictEqual(L.onDay('2027-02', 31), '2027-02-28');
});

test('weken: 600 maanden zonder gat of overlap, nooit korter dan 3 dagen', () => {
  for (let k = 0; k < 600; k++) {
    const m = L.shiftMonth('2000-01', k);
    let prev = 0;
    for (const w of L.weeksOf(m)) { assert.strictEqual(w.start, prev + 1, m); assert.ok(w.end - w.start >= 2, m); prev = w.end; }
    assert.strictEqual(prev, L.daysIn(m), m);
  }
});

test('weekbudgetten: wie elke week alles opdoet, komt op 0 uit', () => {
  for (let k = 0; k < 60; k++) {
    const m = L.shiftMonth('2026-01', k), S = state({ plan: [plan('income', 98765)] });
    for (const w of L.weeksOf(m)) S.tx.push(tx('out', L.weekStatus(S, L.onDay(m, w.end)).budget, L.onDay(m, w.end)));
    assert.strictEqual(L.spentUntil(S, m), 98765, m);
  }
});

test('maandwissel: elke maand begint met een eigen budget', () => {
  const S = state({ plan: [plan('income', 31000)], tx: [tx('out', 30000, '2026-12-31')] });
  assert.strictEqual(L.weekStatus(S, '2027-01-01').pool, 31000);
  assert.strictEqual(L.weekStatus(S, '2026-12-31').left, 1000);
});

test('plan: latere wijziging blijft staan, vroeger verandert niet', () => {
  const p = plan('cost', 5000);
  L.setVersion(p, '2027-02', { cents: 7000, day: 1 });
  L.setVersion(p, '2026-12', { cents: 6000, day: 1 });
  assert.deepStrictEqual(['2026-11', '2026-12', '2027-01', '2027-02'].map((m) => L.versionAt(p, m).cents), [5000, 6000, 6000, 7000]);
});

test('geschat loon: wat binnenkomt vervangt de schatting pas als de maand afgesloten is', () => {
  const p = plan('income', 60000); p.versions[0].est = true;
  const S = state({ plan: [p], tx: [tx('in', 20000, '2026-12-10', { planId: p.id })] });
  assert.strictEqual(L.monthPlan(S, '2026-12').income, 60000);
  p.closed = { '2026-12': true };
  assert.strictEqual(L.monthPlan(S, '2026-12').income, 20000);
  const [t] = S.tx.splice(0);
  L.reopen(S, t);
  assert.strictEqual(L.monthPlan(S, '2026-12').income, 60000, 'na verwijderen telt de schatting weer');
});

test('saldo: elke soort notitie gaat de juiste kant op', () => {
  const S = state({ loans: [{ id: 'l', dir: 'lent', name: 'Sam' }] });
  const d = '2026-12-10';
  S.tx = [tx('out', 1000, d), tx('refund', 300, d), tx('in', 5000, d), tx('deposit', 2000, d), tx('save', 700, d, { toAcc: 'spaar' }), tx('move', 100, d, { toAcc: 'spaar' }),
    tx('loan', 400, d, { loanId: 'l', flow: 'out' }), tx('loan', 150, d, { loanId: 'l', flow: 'in' }), tx('out', 9999, d, { noBal: true })];
  assert.strictEqual(L.balance(S, 'zicht', TODAY), 100000 - 1000 + 300 + 5000 - 2000 - 700 - 100 - 400 + 150);
  assert.strictEqual(L.balance(S, 'spaar', TODAY), 800);
});

test('saldo: ijkpunt telt eerdere notities niet nog eens', () => {
  const S = state({ accounts: [account('zicht', 100000, '2026-12-10')] });
  S.tx = [tx('out', 1000, '2026-12-09'), tx('out', 200, '2026-12-10', { created: '2026-12-10T07:00:00.000Z' }), tx('out', 30, '2026-12-10', { created: '2026-12-10T09:00:00.000Z' })];
  assert.strictEqual(L.balance(S, 'zicht', TODAY), 99970);
});

test('saldo: vaste kosten over de jaarwissel, elk op hun dag en maar een keer', () => {
  const p = plan('cost', 1500); p.versions[0].day = 31;
  const S = state({ plan: [p] });
  assert.strictEqual(L.balance(S, 'zicht', '2026-12-30'), 100000);
  assert.strictEqual(L.balance(S, 'zicht', '2026-12-31'), 98500);
  assert.strictEqual(L.balance(S, 'zicht', '2027-02-28'), 95500);
  S.tx.push(tx('out', 1700, '2026-12-31', { planId: p.id }));
  assert.strictEqual(L.balance(S, 'zicht', '2027-02-28'), 95300, 'genoteerd bedrag vervangt het geplande');
});

test('leningen: open bedrag, vermogen gelijk en weekbedrag onaangeroerd', () => {
  for (const [dir, start, back] of [['lent', 'out', 'in'], ['borrowed', 'in', 'out']]) {
    const S = state({ loans: [{ id: 'l', dir, name: 'Sam' }] });
    S.tx = [tx('loan', 5000, '2026-12-10', { loanId: 'l', flow: start }), tx('loan', 2000, '2026-12-12', { loanId: 'l', flow: back })];
    assert.strictEqual(L.loanOpen(S, S.loans[0]), 3000);
    assert.strictEqual(L.netWorth(S, TODAY), 100000);
    assert.strictEqual(L.spentUntil(S, '2026-12'), 0);
    assert.strictEqual(L.weekStatus(S, TODAY).pool, 0);
  }
});

test('terugbetaling verlaagt de categorie en de maand, vaste kosten tellen niet mee', () => {
  const S = state(); const catId = S.cats[0].id;
  S.tx = [tx('out', 5000, '2026-12-10', { catId }), tx('refund', 2000, '2026-12-11', { catId }), tx('out', 900, '2026-12-11', { catId, planId: 'x' })];
  assert.strictEqual(L.categoryTotals(S, '2026-12')[0].spent, 3000);
  assert.strictEqual(L.spentUntil(S, '2026-12'), 3000);
});

test('jaaroverzicht: enkel het gekozen jaar', () => {
  const S = state({ tx: [tx('out', 1000, '2026-12-31'), tx('out', 2000, '2027-01-01'), tx('save', 500, '2026-12-31', { goalId: 'g' })] });
  const y = L.yearOverview(S, '2026', '2027-01-02');
  assert.deepStrictEqual([y.total, y.saved, y.sums[11]], [1000, 500, 1000]);
  assert.strictEqual(L.yearOverview(S, '2027', '2027-01-02').total, 2000);
});

test('import: zelfde maandrest en saldo als de oude app', () => {
  const d = old({
    incomes: [{ id: 'i', name: 'Werk', amount: 600.1 }], fixed: [{ id: 'f', name: 'Huur', amount: 450 }], goals: [{ id: 'g', name: 'Reis', target: 500 }],
    recurring: [{ id: 'r', name: 'Netflix', amount: 14.99, day: 5 }],
    tx: [{ id: '1', amount: 14.99, note: 'Netflix', date: '2026-12-05', kind: 'out', rec: true, rid: 'r', ts: 1 }, { id: '2', amount: 20.35, envId: 'e1', date: '2026-12-06', ts: 2 },
      { id: '3', amount: 50, goalId: 'g', accountId: 'r1', date: '2026-12-07', kind: 'save', ts: 3 }, { id: '4', amount: 35, date: '2026-12-08', kind: 'in', note: 'Verkoop', ts: 4 },
      { id: '5', amount: 99.99, envId: 'e1', date: '2026-11-06', ts: 5 }],
  });
  const { state: S, skipped } = convert(d);
  assert.strictEqual(skipped, 0);
  assert.strictEqual(L.problem(S), null);
  assert.strictEqual(L.monthPlan(S, '2026-12').free - L.spentUntil(S, '2026-12'), 60010 + 3500 - 45000 - 1499 - 2035 - 5000);
  assert.strictEqual(L.balance(S, 'r1', TODAY), 100000 - 1499 - 2035 - 5000 + 3500 - 9999);
  assert.strictEqual(L.goalSaved(S, 'g'), 5000);
});

test('import: heel oude back-up zonder rekeningen, soorten of ids', () => {
  const { state: S } = convert({ envelopes: [{ name: 'Eten' }], tx: [{ amount: 5, date: '2026-12-01' }, { amount: 'x', date: '2026-12-01' }, { amount: 3, date: 'kapot' }] });
  assert.strictEqual(L.problem(S), null);
  assert.strictEqual(L.spentUntil(S, '2026-12'), 500);
});

test('import: notitie in de toekomst telt een keer, als eenmalige kost', () => {
  const { state: S } = convert(old({ tx: [{ id: '1', amount: 60, date: '2027-01-05', kind: 'out', note: 'Concert' }] }));
  assert.deepStrictEqual(['2026-12', '2027-01', '2027-02'].map((m) => L.monthPlan(S, m).cost), [0, 6000, 0]);
});

// ---------- jaarkosten ----------
const yearly = (o = {}) => ({ id: 'y', name: 'Verzekering', versions: [{ from: '2027-01', cents: 48000, due: '2027-06-15', repeat: true }], ...o });
const charges = (S, months) => months.map((m) => L.monthPlan(S, m).yearly);

test('jaarkost: elke maand een gelijk deel, en na betaling begint het volgende jaar', () => {
  const S = state({ yearly: [yearly({ closed: { '2027-06': true } })], tx: [tx('out', 48000, '2027-06-15', { yearId: 'y' })] });
  assert.strictEqual(L.problem(S), null);
  assert.deepStrictEqual(charges(S, ['2026-12', '2027-01', '2027-05', '2027-06', '2027-07', '2028-06']), [0, 8000, 8000, 8000, 4000, 4000]);
  assert.strictEqual(L.yearlyAt(S, S.yearly[0], '2027-07').due, '2028-06-15');
  assert.strictEqual(L.spentUntil(S, '2027-06'), 0, 'betalen is geen gewone uitgave');
  assert.strictEqual(L.monthPlan(S, '2027-01').free, -8000);
});

test('jaarkost: som van de delen is altijd precies het bedrag', () => {
  for (let k = 0; k < 24; k++) for (const cents of [1, 1000, 9999, 48001]) {
    const S = state({ yearly: [yearly({ versions: [{ from: '2027-01', cents, due: L.shiftMonth('2027-01', k) + '-10', repeat: false }] })] });
    const list = charges(S, Array.from({ length: k + 3 }, (_, i) => L.shiftMonth('2027-01', i)));
    assert.strictEqual(list.reduce((a, b) => a + b, 0), cents);
    assert.ok(list.every((c) => c >= 0));
  }
});

test('jaarkost: duurder, goedkoper of vroeger betaald komt in die maand terecht', () => {
  const S = state({ yearly: [yearly({ closed: { '2027-06': true } })], tx: [tx('out', 50000, '2027-06-15', { yearId: 'y' })] });
  assert.strictEqual(charges(S, ['2027-06'])[0], 10000, '20 euro duurder');
  S.tx[0].cents = 30000;
  assert.strictEqual(charges(S, ['2027-06'])[0], -10000, 'wat te veel opzij stond komt vrij');
  const T = state({ yearly: [yearly({ closed: { '2027-03': true } })], tx: [tx('out', 48000, '2027-03-10', { yearId: 'y' })] });
  assert.deepStrictEqual(charges(T, ['2027-02', '2027-03', '2027-04']), [8000, 32000, 3200]);
  assert.strictEqual(L.yearlyAt(T, T.yearly[0], '2027-04').due, '2028-06-15');
});

test('jaarkost: meerdere kleine betalingen blijven in het potje tot het afgerond is', () => {
  const S = state({ yearly: [yearly()], tx: [tx('out', 2000, '2027-05-01', { yearId: 'y' }), tx('out', 3000, '2027-06-02', { yearId: 'y' })] });
  assert.deepStrictEqual(charges(S, ['2027-05', '2027-06', '2027-07']), [8000, 8000, 0]);
  assert.strictEqual(L.yearlyAt(S, S.yearly[0], '2027-06').pot, 43000);
  S.yearly[0].closed = { '2027-07': true };
  assert.deepStrictEqual(charges(S, ['2027-06', '2027-07', '2027-08']), [8000, -43000, 4364]);
});

test('jaarkost: aanpassen verandert vroegere maanden niet', () => {
  const S = state({ yearly: [yearly()] });
  S.yearly[0].versions.push({ from: '2027-04', cents: 60000, due: '2027-06-15', repeat: true });
  assert.deepStrictEqual(charges(S, ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06']), [8000, 8000, 8000, 12000, 12000, 12000]);
});

test('jaarkost: stoppen maakt het potje vrij, een betaling verwijderen zet het terug open', () => {
  const S = state({ yearly: [yearly()] });
  L.stopYearly(S, S.yearly[0], '2027-03');
  assert.deepStrictEqual(charges(S, ['2027-02', '2027-03', '2027-04', '2028-06']), [8000, -16000, 0, 0]);
  assert.strictEqual(L.yearlyAt(S, S.yearly[0], '2027-04').ended, true);
  const T = state({ yearly: [yearly({ closed: { '2027-06': true } })] }), t = tx('out', 48000, '2027-06-15', { yearId: 'y' });
  L.reopen(T, t);
  assert.ok(!T.yearly[0].closed['2027-06']);
});

test('jaarkost: staat bij "komt nog" in de maand zelf, tot ze betaald is', () => {
  const S = state({ yearly: [yearly()] });
  assert.strictEqual(L.upcoming(S, '2027-05-20').length, 0);
  assert.deepStrictEqual(L.upcoming(S, '2027-06-10').map((x) => [x.yearId, x.cents, x.date]), [['y', 48000, '2027-06-15']]);
  S.tx.push(tx('out', 48000, '2027-06-09', { yearId: 'y' })); S.yearly[0].closed = { '2027-06': true };
  assert.strictEqual(L.upcoming(S, '2027-06-10').length, 0);
});

test('gegevens zonder jaarkosten blijven geldig, foute jaarkosten niet', () => {
  assert.strictEqual(L.problem(state()), null);
  assert.strictEqual(L.problem(state({ yearly: [yearly({ versions: [] })] })), 'fout in de jaarkosten');
  assert.strictEqual(L.problem(state({ goals: [{ id: 'g', name: 'Reis', target: 100, by: 'juli' }] })), 'fout in een spaardoel');
});

test('spaardoel met einddatum: bedrag per maand volgt wat er al gespaard is', () => {
  const S = state({ goals: [{ id: 'g', name: 'Reis', target: 90000, by: '2027-07' }] });
  assert.strictEqual(L.goalNeed(S, 'g', 90000, '2027-07', '2027-02'), 15000);
  S.tx.push(tx('save', 30000, '2027-01-10', { goalId: 'g' }), tx('save', 10000, '2027-02-10', { goalId: 'g' }));
  assert.strictEqual(L.goalNeed(S, 'g', 90000, '2027-07', '2027-02'), 10000, 'deze maand hoort bij het plan van deze maand');
  assert.strictEqual(L.goalNeed(S, 'g', 20000, '2027-07', '2027-02'), 0);
});

// ---------- eerder gevonden fouten ----------
test('een stopgezette kost komt niet terug als je het bedrag van deze maand aanpast', () => {
  const huur = plan('cost', 60000);
  L.endPlan(huur, '2027-01');
  assert.strictEqual(L.versionAt(huur, '2027-01'), null, 'eerst echt gestopt');
  L.setVersion(huur, '2026-12', { cents: 62000, day: 1, acc: 'zicht', est: false });
  assert.strictEqual(L.monthPlan(state({ plan: [huur] }), '2026-12').cost, 62000);
  assert.strictEqual(L.monthPlan(state({ plan: [huur] }), '2027-01').cost, 0, 'januari blijft gestopt');
});

test('geld verplaatsen naar een rekening zonder saldo verandert je vermogen niet', () => {
  const S = state({ accounts: [account('zicht', 100000), account('cash', null)] });
  const before = L.netWorth(S, TODAY);
  S.tx.push(tx('move', 20000, '2026-12-15', { toAcc: 'cash' }));
  assert.strictEqual(L.netWorth(S, TODAY), before);
});

test('sparen naar een rekening zonder saldo verandert je vermogen niet', () => {
  const S = state({ accounts: [account('zicht', 100000), account('spaar', null)], goals: [{ id: 'g', name: 'Reis', target: 0, acc: 'spaar' }] });
  const before = L.netWorth(S, TODAY);
  S.tx.push(tx('save', 20000, '2026-12-15', { goalId: 'g', toAcc: 'spaar' }));
  assert.strictEqual(L.netWorth(S, TODAY), before);
});

test('uitlenen via een rekening zonder saldo maakt je niet rijker', () => {
  const S = state({ accounts: [account('zicht', null)], loans: [{ id: 'l', dir: 'lent', name: 'Sam' }] });
  const before = L.netWorth(S, TODAY);
  S.tx.push(tx('loan', 5000, '2026-12-15', { loanId: 'l', flow: 'out' }));
  assert.strictEqual(L.netWorth(S, TODAY), before);
});

test('het maandtekort telt de uitgaven van deze week mee', () => {
  const S = state({ plan: [plan('income', 10000)], tx: [tx('out', 12000, '2026-12-02'), tx('out', 5000, '2026-12-09')] });
  assert.strictEqual(L.weekStatus(S, '2026-12-10').short, 7000, '100 binnen, 170 uit');
});

test('een week die het hele maandbudget overschrijdt is meteen een tekort', () => {
  const S = state({ plan: [plan('income', 10000)], tx: [tx('out', 12000, '2026-12-02')] });
  assert.strictEqual(L.weekStatus(S, '2026-12-03').short, 2000, '100 binnen, 120 uit');
});

test('import telt een abonnement niet mee als de oude app het deze maand niet boekte', () => {
  // Op 20 december toegevoegd met dag 5: de oude app boekte het pas vanaf januari.
  const d = old({ recurring: [{ id: 'r', name: 'Netflix', amount: 15, day: 5 }] });
  const S = M.convert(d, M.questions(d, TODAY), TODAY, NOW).state;
  assert.strictEqual(L.monthPlan(S, '2027-01').cost, 1500, 'januari wel');
  assert.strictEqual(L.monthPlan(S, '2026-12').cost, 0, 'december niet');
});

test('de categorieen van het jaaroverzicht tellen op tot het totaal', () => {
  const S = state();
  S.tx = [tx('out', 10000, '2026-12-02', { catId: S.cats[0].id }), tx('refund', 4000, '2026-12-09')];
  const y = L.yearOverview(S, '2026', TODAY);
  assert.strictEqual(y.total, 6000);
  assert.strictEqual(y.cats.reduce((s, r) => s + r.spent, 0), y.total);
});

test('een maand zonder uitgaven telt mee in het gemiddelde als je de app al gebruikte', () => {
  const S = state({ tx: [tx('out', 3000, '2026-12-02'), tx('out', 10000, '2027-02-02')] });
  assert.strictEqual(L.yearOverview(S, '2027', '2027-02-20').average, 5000, '100 euro over januari en februari');
});

test('0.500 is ongeldig, geen 500 euro', () => {
  assert.strictEqual(L.parseAmount('0.500'), null);
});

test('bijwerken na een pauze verdeelt precies het ingevulde bedrag', () => {
  const list = L.spreadCatchUp(30, '2027-05-14', '2027-06-28', {});
  assert.strictEqual(list.reduce((s, t) => s + t.cents, 0), 30);
});

test('bijwerken na een pauze: 3000 verdelingen, altijd exact en nooit negatief', () => {
  for (let i = 0; i < 3000; i++) {
    const from = L.shiftDay('2026-01-01', i % 700), cents = 1 + (i * 37) % 5000;
    const list = L.spreadCatchUp(cents, from, L.shiftDay(from, 4 + i % 60), {});
    assert.strictEqual(list.reduce((s, t) => s + t.cents, 0), cents);
    assert.ok(list.every((t) => t.cents > 0));
  }
});

test('een gestopte kost kan je later wel opnieuw starten, en een eenmalige kan doorlopend worden', () => {
  const p = plan('cost', 5000);
  L.endPlan(p, '2027-01');
  L.setVersion(p, '2027-03', { cents: 7000, day: 1 });
  assert.deepStrictEqual(['2026-12', '2027-01', '2027-03', '2027-09'].map((m) => (L.versionAt(p, m) || {}).cents), [5000, undefined, 7000, 7000]);
  const q = plan('cost', 5000, { versions: [{ from: '2026-12', to: '2026-12', cents: 5000, day: 1 }] });
  L.setVersion(q, '2026-12', { cents: 5000, day: 1, to: undefined });
  assert.strictEqual(L.versionAt(q, '2027-05').cents, 5000);
});

test('rekening zonder saldo: vaste kosten tellen pas vanaf de start van de app', () => {
  const p = plan('cost', 1000); p.versions[0].day = 10;
  const S = state({ since: '2026-11-15', accounts: [account('zicht', null)], plan: [p] });
  assert.strictEqual(L.balance(S, 'zicht', TODAY), -1000);
});

test('import: abonnement telt deze maand als het geboekt is, nog komt, of nog geboekt moest worden', () => {
  const cost = (o, day) => { const d = old({ recurring: [{ id: 'r', name: 'Netflix', amount: 15, day }], ...o }); return L.monthPlan(convert(d).state, '2026-12').cost; };
  assert.strictEqual(cost({ tx: [{ id: '1', amount: 15, note: 'Netflix', date: '2026-12-05', kind: 'out', rec: true, rid: 'r', ts: 1 }] }, 5), 1500, 'geboekt');
  assert.strictEqual(cost({}, 28), 1500, 'komt nog');
  assert.strictEqual(cost({ recDone: '2026-12-01' }, 5), 1500, 'back-up van voor de vervaldag');
});
