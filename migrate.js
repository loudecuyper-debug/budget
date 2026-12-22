// Neemt data over uit de oude app (budget-v1). Verandert de oude data nooit.
import * as L from './logic.js';

export const isOld = (d) => !!d && typeof d === 'object' && d.v === undefined && Array.isArray(d.envelopes) && Array.isArray(d.tx);

const cents = (n) => Math.round((Number(n) || 0) * 100);
const ICONS = { '🛒': 'kar', '🍜': 'eten', '🍔': 'eten', '🍕': 'eten', '🎲': 'spel', '🎮': 'spel', '🚋': 'trein', '🚆': 'trein', '🚌': 'trein', '👕': 'kleding', '👟': 'kleding', '💊': 'zorg', '🎁': 'cadeau', '🏠': 'huis', '📚': 'boek', '☕': 'koffie', '🎯': 'label' };

// Maakt de oude data gelijkvormig: enkel echte records, met unieke ids. Geeft altijd hetzelfde resultaat.
export function normalize(d) {
  const list = (x) => (Array.isArray(x) ? x.filter((o) => o && typeof o === 'object') : []);
  const clean = (name, used = new Set()) => {
    const map = new Map();
    const items = list(d[name]).map((x, i) => {
      const old = x.id == null || x.id === '' ? null : String(x.id);
      let id = old || `${name}-${i}`;
      while (used.has(id)) id += `-${i}`;
      used.add(id);
      if (old && !map.has(old)) map.set(old, id);
      return { ...x, id };
    });
    return { items, find: (id) => (id == null ? undefined : map.get(String(id))) };
  };
  const planIds = new Set();
  const incomes = clean('incomes', planIds), fixed = clean('fixed', planIds), recurring = clean('recurring', planIds);
  const envelopes = clean('envelopes'), goals = clean('goals'), accounts = clean('accounts'), tx = clean('tx');
  return {
    ...d, incomes: incomes.items, fixed: fixed.items, recurring: recurring.items, envelopes: envelopes.items, goals: goals.items,
    accounts: accounts.items.length ? accounts.items : [{ id: 'oud-rekening', name: 'Zichtrekening', start: 0 }],
    tx: tx.items.map((t) => ({ ...t, date: String(t.date), kind: t.kind || 'out', envId: envelopes.find(t.envId), goalId: goals.find(t.goalId), rid: recurring.find(t.rid), accountId: accounts.find(t.accountId) })),
  };
}

// Oude rekensom: saldo van een rekening zoals de oude app het toonde.
export function oldBalance(d, acc, today) {
  const first = (d.accounts || [])[0];
  const of = (t) => t.accountId || (first && first.id);
  return cents(acc.start) + d.tx.reduce((s, t) => {
    if (of(t) !== acc.id || t.date > today) return s;
    const kind = t.kind || 'out', c = cents(t.amount);
    return s + (kind === 'in' ? c : kind === 'out' ? -c : t.accountId ? -c : 0);
  }, 0);
}

// Wat de gebruiker nog even moet bevestigen, met een voorstel.
export function questions(old, today) {
  const d = normalize(old), month = L.monthOf(today), accounts = d.accounts;
  const incomes = d.incomes.filter((x) => cents(x.amount) > 0).map((x) => ({ id: x.id, name: x.name || 'Inkomen', cents: cents(x.amount), est: false, day: 1 }));
  // Lijkt een ontvangst op een maandinkomen, dan stellen we dat voor: anders telt het dubbel.
  const free = new Set(incomes.map((x) => x.id));
  const guess = (c) => { const hit = incomes.find((x) => free.has(x.id) && Math.abs(x.cents - c) <= x.cents * 0.4); if (hit) free.delete(hit.id); return hit ? hit.id : ''; };
  return {
    incomes,
    fixed: (d.fixed || []).filter((x) => cents(x.amount) > 0).map((x) => ({ id: x.id, name: x.name || 'Vaste kost', cents: cents(x.amount), deposit: false, day: 1 })),
    received: d.tx.filter((t) => t.kind === 'in' && L.isDate(t.date) && t.date.startsWith(month) && t.date <= today && cents(t.amount) > 0)
      .map((t) => ({ id: t.id, name: t.note || 'Extra inkomst', cents: cents(t.amount), date: t.date, planId: guess(cents(t.amount)) })),
    accounts: accounts.map((a) => ({ id: a.id, name: a.name || 'Rekening', cents: oldBalance(d, a, today) })),
    goals: (d.goals || []).map((g) => ({ id: g.id, name: g.name || 'Spaardoel', acc: accounts[0].id })),
  };
}

export function convert(old, q, today, now) {
  const d = normalize(old);
  const month = L.monthOf(today), S = L.emptyState(today);
  S.ready = true;
  S.theme = d.theme === 'dark' ? 'dark' : 'light';
  S.accounts = q.accounts.map((a) => ({ id: a.id, name: a.name, checks: [{ at: now, date: today, cents: a.cents }] }));
  S.defaultAcc = S.accounts[0].id;
  const acc = S.defaultAcc, accIds = new Set(S.accounts.map((a) => a.id));

  S.cats = d.envelopes.map((e, i) => ({
    id: e.id, name: e.name || 'Categorie', icon: ICONS[e.emoji] || 'label',
    ...(ICONS[e.emoji] || !e.emoji ? {} : { emoji: e.emoji }),
    color: L.COLORS[[0, 1, 2, 4, 3, 5, 6, 7][(e.ci == null ? i : e.ci) % 8]], limits: [],
  }));
  const catIds = new Set(S.cats.map((c) => c.id));
  S.goals = q.goals.map((g) => {
    return { id: g.id, name: g.name, target: cents(d.goals.find((x) => x.id === g.id).target), acc: g.acc };
  });
  const goalIds = new Set(S.goals.map((g) => g.id));

  for (const x of q.incomes) S.plan.push({ id: x.id, type: 'income', name: x.name, versions: [{ from: month, cents: x.cents, day: x.day, acc, est: x.est }] });
  const deposits = q.fixed.filter((x) => x.deposit);
  for (const x of q.fixed.filter((y) => !y.deposit)) S.plan.push({ id: x.id, type: 'cost', est: false, name: x.name, versions: [{ from: month, cents: x.cents, day: x.day, acc }] });
  if (deposits.length) {
    S.plan.push({ id: L.uid(), type: 'deposit', est: true, name: 'Gemeenschappelijke rekening', versions: [{ from: month, cents: deposits.reduce((s, x) => s + x.cents, 0), day: 1, acc }] });
  }
  const recs = (d.recurring || []).filter((r) => cents(r.amount) > 0);
  const recOf = (t) => recs.find((x) => x.id === t.rid) || (!t.rid && recs.find((x) => (x.name || 'Terugkerend') === t.note)) || null;
  // Dag al voorbij en toch niet geboekt door de oude app: dan begint het pas volgende maand.
  const doneUntil = L.isDate(d.recDone) ? d.recDone : today;
  const startOf = (r) => {
    const due = L.onDay(month, Number(r.day) || 1);
    const booked = d.tx.some((t) => t.rec && t.kind === 'out' && t.date.startsWith(month) && recOf(t) === r);
    return !booked && due <= today && due <= doneUntil ? L.shiftMonth(month, 1) : month;
  };
  for (const r of recs) S.plan.push({ id: r.id, type: 'cost', est: false, name: r.name || 'Abonnement', versions: [{ from: startOf(r), cents: cents(r.amount), day: Number(r.day) || 1, acc }] });

  const asWage = new Map(q.received.filter((r) => r.planId).map((r) => [r.id, r.planId]));
  const used = new Set();
  let skipped = 0;
  for (const t of d.tx) {
    const c = cents(t.amount);
    const kind = { in: 'in', save: 'save' }[t.kind] || 'out';
    if (c <= 0 || !L.isDate(t.date) || (t.date > today && kind === 'save')) { skipped++; continue; }
    if (t.date > today) {
      // De nieuwe app kent geen notities in de toekomst: dit wordt een eenmalige regel in het plan.
      const m = L.monthOf(t.date);
      S.plan.push({ id: L.uid(), type: kind === 'in' ? 'income' : 'cost', name: String(t.note || (kind === 'in' ? 'Extra inkomst' : 'Geplande kost')), versions: [{ from: m, to: m, cents: c, day: L.dayOf(t.date), acc: accIds.has(t.accountId) ? t.accountId : acc, est: false }] });
      continue;
    }
    const own = t.accountId && accIds.has(t.accountId) ? t.accountId : null;
    const n = { id: t.id && !used.has(t.id) ? t.id : L.uid(), kind, cents: c, date: t.date, created: new Date(Math.min(Number(t.ts) || 0, Date.parse(now))).toISOString(), acc: own || (kind === 'save' ? null : acc) };
    if (t.note) n.note = String(t.note);
    if (kind === 'out') {
      if (catIds.has(t.envId)) n.catId = t.envId;
      if (t.rec) {
        const r = recOf(t);
        if (r) n.planId = r.id;
      }
    }
    if (kind === 'in' && asWage.has(t.id)) {
      n.planId = asWage.get(t.id);
      S.plan.find((x) => x.id === n.planId).closed = { [month]: true };
    }
    if (kind === 'save') {
      if (goalIds.has(t.goalId)) n.goalId = t.goalId;
      const goal = S.goals.find((g) => g.id === t.goalId);
      if (own && goal) n.toAcc = goal.acc;
    }
    used.add(n.id);
    S.tx.push(n);
  }
  return { state: S, skipped };
}
