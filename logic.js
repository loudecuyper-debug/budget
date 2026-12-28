// Pure rekenregels: geen scherm, geen opslag. Bedragen zijn altijd hele centen.
export const VERSION = 2;
export const MAX_LIMITS = 3;
export const COLORS = ['groen', 'oker', 'paars', 'blauw', 'klei', 'olijf', 'roze', 'steen'];

let seq = 0;
export const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- datums ----------
const p2 = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const monthOf = (date) => date.slice(0, 7);
export const dayOf = (date) => Number(date.slice(8, 10));
export const onDay = (month, day) => `${month}-${p2(Math.min(Math.max(1, day || 1), daysIn(month)))}`;
export function daysIn(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
}
export function shiftDay(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return iso(new Date(y, m - 1, d + n));
}
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 864e5);

// ---------- bedragen ----------
// "1.250,50" "12,5" "12.50" "1.250" -> centen; ongeldig -> null
export function parseAmount(text) {
  let s = String(text == null ? '' : text).replace(/[€\s ]/g, '');
  if (s === '') return null;
  const neg = /^[-−]/.test(s);
  if (neg) s = s.slice(1);
  if (s.includes(',')) {
    if (!/^(\d+|[1-9]\d{0,2}(\.\d{3})+)?(,\d{0,2})$/.test(s)) return null;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d*\.?\d{0,2}$/.test(s) || !/\d/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return Number.isSafeInteger(cents) ? (neg ? -cents : cents) : null;
}

// ---------- weken ----------
// Maandag tot zondag binnen de maand; stukken van 1 of 2 dagen horen bij de week ernaast.
export function weeksOf(month) {
  const n = daysIn(month);
  const [y, m] = month.split('-').map(Number);
  const weeks = [];
  let start = 1;
  for (let d = 1; d <= n; d++) {
    if (new Date(y, m - 1, d).getDay() === 0 || d === n) { weeks.push({ start, end: d }); start = d + 1; }
  }
  const len = (w) => w.end - w.start + 1;
  if (len(weeks[0]) < 3) { weeks[1].start = 1; weeks.shift(); }
  if (len(weeks[weeks.length - 1]) < 3) { const last = weeks.pop(); weeks[weeks.length - 1].end = last.end; }
  return weeks;
}
export const weekAt = (date) => weeksOf(monthOf(date)).find((w) => dayOf(date) >= w.start && dayOf(date) <= w.end);

// ---------- plan ----------
export function versionAt(item, month) {
  let best = null;
  for (const v of item.versions) if (v.from <= month && (!best || v.from > best.from)) best = v;
  return best && best.to && best.to < month ? null : best;
}
// Latere geplande wijzigingen blijven staan, en ook een einddatum, tenzij `data` zelf een `to` meegeeft.
export function setVersion(item, from, data) {
  const old = versionAt(item, from), end = old && old.to && !('to' in data) ? { to: old.to } : {};
  item.versions = item.versions.filter((v) => v.from !== from).concat([{ from, ...end, ...data }]);
}
// Schatting of vast bedrag hoort bij de versie, zodat vroeger niet verandert.
export function estAt(item, month) {
  if (item.type === 'deposit' || item.type === 'saving') return true;
  const v = versionAt(item, month);
  return !!(v && v.est != null ? v.est : item.est);
}
// Stopt vanaf `from`; vroegere maanden blijven staan.
export function endPlan(item, from) {
  const before = shiftMonth(from, -1);
  item.versions = item.versions.filter((v) => v.from < from).map((v) => (!v.to || v.to > before ? { ...v, to: before } : v));
}
const total = (list) => list.reduce((s, t) => s + t.cents, 0);
export const txIn = (S, month) => S.tx.filter((t) => monthOf(t.date) === month);

export function linkedTx(S, item, month) {
  return S.tx.filter((t) => monthOf(t.date) === month && (
    item.type === 'deposit' ? t.kind === 'deposit'
      : item.type === 'saving' ? t.kind === 'save' && t.goalId === item.goalId
        : t.planId === item.id));
}
// Gepland bedrag zonder wat echt genoteerd werd.
export function plannedAmount(item, month) {
  const v = versionAt(item, month);
  if (!v) return 0;
  return item.ex && month in item.ex ? (item.ex[month] == null ? 0 : item.ex[month]) : v.cents;
}
export function planAmount(S, item, month) {
  const linked = linkedTx(S, item, month);
  const sum = total(linked);
  if (item.closed && item.closed[month]) return sum;
  const plan = plannedAmount(item, month);
  return estAt(item, month) ? Math.max(plan, sum) : linked.length ? sum : plan;
}
export const isOpenEstimate = (S, item, month) =>
  estAt(item, month) && !(item.closed && item.closed[month]) && plannedAmount(item, month) > total(linkedTx(S, item, month));
// Na verwijderen of verplaatsen van een notitie: is er niets meer, dan telt de schatting weer.
export function reopen(S, t) {
  const month = monthOf(t.date);
  for (const item of S.plan) {
    const hit = item.type === 'deposit' ? t.kind === 'deposit' : item.id === t.planId;
    if (hit && item.closed && item.closed[month] && !linkedTx(S, item, month).length) delete item.closed[month];
  }
  const y = t.yearId && (S.yearly || []).find((x) => x.id === t.yearId);
  if (y && y.closed && y.closed[month] && !txIn(S, month).some((x) => x.yearId === y.id)) delete y.closed[month];
}

// ---------- jaarkosten ----------
// Een grote kost die elke maand een deel opzij krijgt. Loopt alle maanden af: `charge` gaat die maand van het vrije bedrag af,
// `pot` staat opzij. Een betaling komt uit het potje; is de kost afgerond (`closed`), dan komt het verschil in die maand terecht.
const firstMonth = (item) => item.versions.reduce((a, v) => (!a || v.from < a ? v.from : a), null);
const monthsTo = (from, to) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
export function yearlyAt(S, item, month) {
  const paidIn = {}, first = firstMonth(item), sorted = [...item.versions].sort((a, b) => (a.from < b.from ? -1 : 1));
  for (const t of S.tx) if (t.yearId === item.id && t.kind === 'out') paidIn[monthOf(t.date)] = (paidIn[monthOf(t.date)] || 0) + t.cents;
  if (month < first) return { ...sorted[0], charge: paidIn[month] || 0, pot: 0, paid: 0, started: false, ended: false, closed: false };
  let cur = null, funded = 0, paid = 0, ended = false, out = null;
  for (let m = first; m <= month; m = shiftMonth(m, 1)) {
    const v = item.versions.find((x) => x.from === m);
    if (v) { cur = { ...v }; ended = false; }
    const now = paidIn[m] || 0;
    if (ended) { out = { ...cur, charge: now, pot: 0, paid: 0, started: true, ended, closed: false }; continue; }
    paid += now;
    const closed = !!(item.closed && item.closed[m]), missing = Math.max(cur.cents, paid) - funded;
    const share = missing < 0 ? missing : Math.ceil(missing / Math.max(1, monthsTo(m, monthOf(cur.due)) + 1));
    const charge = closed ? paid - funded : Math.max(paid - funded, share);
    funded += charge;
    if (closed) {
      if (cur.repeat) do cur.due = onDay(shiftMonth(monthOf(cur.due), 12), dayOf(cur.due)); while (monthOf(cur.due) <= m);
      else ended = true;
      funded = paid = 0;
    }
    out = { ...cur, charge, pot: funded - paid, paid, started: true, ended, closed };
  }
  return out;
}
// Stopt in `month`: wat opzij stond komt die maand vrij, vroegere maanden blijven staan.
export function stopYearly(S, item, month) {
  const { cents, due } = yearlyAt(S, item, month);
  if (firstMonth(item) >= month && !S.tx.some((t) => t.yearId === item.id)) { S.yearly = S.yearly.filter((x) => x.id !== item.id); return; }
  item.versions = item.versions.filter((v) => v.from < month).concat([{ from: month, cents, due, repeat: false }]);
  item.closed = { ...item.closed, [month]: true };
}

export function monthPlan(S, month) {
  const r = { income: 0, cost: 0, deposit: 0, saving: 0, yearly: 0 };
  for (const item of S.plan) r[item.type] += planAmount(S, item, month);
  const ids = new Set(S.plan.map((x) => x.id));
  const savingGoals = new Set(S.plan.filter((x) => x.type === 'saving').map((x) => x.goalId));
  const hasDeposit = S.plan.some((x) => x.type === 'deposit');
  for (const t of txIn(S, month)) {
    if (t.kind === 'in' && !ids.has(t.planId)) r.income += t.cents;
    if (t.kind === 'deposit' && !hasDeposit) r.deposit += t.cents;
    if (t.kind === 'save' && !savingGoals.has(t.goalId)) r.saving += t.cents;
  }
  for (const y of S.yearly || []) r.yearly += yearlyAt(S, y, month).charge;
  r.free = r.income - r.cost - r.deposit - r.saving - r.yearly;
  r.estimated = S.plan.some((x) => x.type === 'income' && isOpenEstimate(S, x, month));
  return r;
}

// Gewone uitgave: positief, terugbetaling negatief. Vaste kosten (planId) en jaarkosten (yearId) horen bij het plan.
export const spendOf = (t) => (t.kind === 'out' && !t.planId && !t.yearId ? t.cents : t.kind === 'refund' ? -t.cents : 0);

export function weekStatus(S, today) {
  const month = monthOf(today), day = dayOf(today), n = daysIn(month);
  const week = weekAt(today), plan = monthPlan(S, month);
  let before = 0, spread = 0, spent = 0;
  const perDay = {};
  for (const t of txIn(S, month)) {
    const c = spendOf(t), d = dayOf(t.date);
    if (!c) continue;
    if (t.spread) spread += c;
    else if (d < week.start) before += c;
    else if (d <= week.end) { spent += c; perDay[d] = (perDay[d] || 0) + c; }
  }
  const pool = plan.free - spread - before;
  const length = week.end - week.start + 1, remaining = n - week.start + 1;
  const budget = Math.max(0, Math.floor(pool * length / remaining));
  return {
    month, day, week, plan, before, spread, spent, perDay, pool, length, remaining, budget,
    left: Math.max(0, budget - spent), over: Math.max(0, spent - budget),
    short: Math.max(0, spent - pool), lastWeek: week.end === n,
  };
}

// ---------- vaste kosten die nog komen ----------
export function upcoming(S, today) {
  const month = monthOf(today);
  return S.plan.filter((x) => x.type === 'cost' && !linkedTx(S, x, month).length && plannedAmount(x, month) > 0)
    .map((x) => ({ id: x.id, name: x.name, cents: plannedAmount(x, month), date: onDay(month, versionAt(x, month).day) }))
    .concat((S.yearly || []).map((y) => ({ y, s: yearlyAt(S, y, month) }))
      .filter(({ s }) => s.started && !s.ended && monthOf(s.due) === month && s.pot > 0)
      .map(({ y, s }) => ({ id: y.id, yearId: y.id, name: y.name, cents: s.pot, date: s.due })))
    .filter((x) => x.date > today).sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ---------- categorieen ----------
export function limitAt(cat, month) {
  let best = null;
  for (const l of cat.limits || []) if (l.from <= month && (!best || l.from > best.from)) best = l;
  return best ? best.cents : null;
}
export function setLimit(cat, month, cents) {
  cat.limits = (cat.limits || []).filter((l) => l.from < month).concat([{ from: month, cents }]);
}
export const limitCount = (S, month, exceptId) =>
  S.cats.filter((c) => !c.archived && c.id !== exceptId && limitAt(c, month) != null).length;

export const catOf = (S, t) => (t.catId && S.cats.some((c) => c.id === t.catId) ? t.catId : null);
export function categoryTotals(S, month, untilDay = 31) {
  const sums = new Map();
  for (const t of txIn(S, month)) {
    const c = spendOf(t);
    if (c && dayOf(t.date) <= untilDay) { const id = catOf(S, t); sums.set(id, (sums.get(id) || 0) + c); }
  }
  const rows = S.cats.filter((c) => sums.has(c.id) || (!c.archived && limitAt(c, month) != null))
    .map((cat) => ({ cat, spent: sums.get(cat.id) || 0, limit: cat.archived ? null : limitAt(cat, month) }));
  if (sums.has(null)) rows.push({ cat: null, spent: sums.get(null), limit: null });
  return rows.sort((a, b) => b.spent - a.spent);
}
export const spentUntil = (S, month, untilDay = 31) =>
  txIn(S, month).reduce((s, t) => s + (dayOf(t.date) <= untilDay ? spendOf(t) : 0), 0);

// Een heel jaar: uitgaven per maand, per categorie en wat je spaarde. Enkel maanden tot `today` tellen voor het gemiddelde.
export function yearOverview(S, year, today) {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const sums = months.map((m) => spentUntil(S, m));
  const per = new Map();
  for (const m of months) for (const r of categoryTotals(S, m)) {
    const id = r.cat ? r.cat.id : null;
    if (r.spent) per.set(id, { cat: r.cat, spent: ((per.get(id) || {}).spent || 0) + r.spent });
  }
  const done = months.filter((m) => m <= monthOf(today));
  // Vanaf de allereerste notitie, ook als die in een vroeger jaar valt.
  const first = S.tx.reduce((a, t) => (!a || t.date < a ? t.date : a), null);
  const counted = first ? done.filter((m) => m >= monthOf(first)) : [];
  const total = sums.reduce((a, b) => a + b, 0);
  const saved = S.tx.filter((t) => t.kind === 'save' && t.date.startsWith(year + '-')).reduce((s, t) => s + t.cents, 0);
  return { months, sums, total, saved, average: counted.length ? Math.round(total / counted.length) : 0, cats: [...per.values()].filter((r) => r.spent !== 0).sort((a, b) => b.spent - a.spent) };
}

// ---------- rekeningen ----------
export function balance(S, accId, today) {
  const acc = S.accounts.find((a) => a.id === accId);
  if (!acc) return 0;
  // Zonder ijkpunt telt de rekening vanaf 0, anders verdwijnt geld dat je erheen verplaatst uit je vermogen.
  const check = acc.checks.length ? acc.checks.reduce((a, b) => (b.at > a.at ? b : a)) : null;
  const start = check ? check.date : S.since || today;
  let sum = check ? check.cents : 0;
  for (const t of S.tx) {
    if (t.noBal || t.date > today || (check && (t.date < start || (t.date === start && t.created <= check.at)))) continue;
    if (t.acc === accId) sum += t.kind === 'in' || t.kind === 'refund' || (t.kind === 'loan' && t.flow === 'in') ? t.cents : -t.cents;
    if (t.toAcc === accId && (t.kind === 'move' || t.kind === 'save')) sum += t.cents;
  }
  // Vaste bedragen op hun dag, tenzij ze al als transactie bestaan. De dag van het ijkpunt zit er al in.
  for (const item of S.plan) {
    if (item.type !== 'income' && item.type !== 'cost') continue;
    for (let m = monthOf(start); m <= monthOf(today); m = shiftMonth(m, 1)) {
      const v = versionAt(item, m);
      if (!v || estAt(item, m) || v.acc !== accId || linkedTx(S, item, m).length) continue;
      const date = onDay(m, v.day);
      if (date > start && date <= today) sum += (item.type === 'income' ? 1 : -1) * plannedAmount(item, m);
    }
  }
  return sum;
}
// ---------- geleend en uitgeleend ----------
// Uitgeleend: geld gaat eruit (flow 'out'), terugbetaling komt binnen. Geleend: omgekeerd. Telt nooit als uitgave.
export function loanOpen(S, loan) {
  const start = loan.dir === 'lent' ? 'out' : 'in';
  return (S.tx || []).reduce((s, t) => (t.kind === 'loan' && t.loanId === loan.id ? s + (t.flow === start ? t.cents : -t.cents) : s), 0);
}
export const loanLabel = (loan, t) => (!loan ? 'Lening' : (loan.dir === 'lent') === (t.flow === 'out') ? (loan.dir === 'lent' ? 'Uitgeleend' : 'Geleend') : 'Terugbetaald');
export function loanTotals(S) {
  let get = 0, owe = 0;
  for (const l of S.loans || []) { const o = Math.max(0, loanOpen(S, l)); if (l.dir === 'lent') get += o; else owe += o; }
  return { get, owe };
}
export const netWorth = (S, today) => { const l = loanTotals(S); return S.accounts.filter((a) => !a.archived).reduce((s, a) => s + balance(S, a.id, today), 0) + l.get - l.owe; };
export const goalSaved = (S, id) => total(S.tx.filter((t) => t.kind === 'save' && t.goalId === id));
// Wat je per maand opzij moet zetten om het doel in `by` te halen, deze maand inbegrepen.
export function goalNeed(S, id, target, by, month) {
  const before = total(S.tx.filter((t) => t.kind === 'save' && t.goalId === id && monthOf(t.date) < month));
  return Math.max(0, Math.ceil((target - before) / Math.max(1, monthsTo(month, by) + 1)));
}

// ---------- bijwerken na een pauze ----------
export function missedDays(S, today) {
  const dates = S.tx.filter((t) => (t.kind === 'out' || t.kind === 'refund') && !t.planId && !t.yearId && t.date <= today).map((t) => t.date);
  const first = S.since || null;
  let last = dates.length ? dates.reduce((a, b) => (b > a ? b : a)) : first;
  if (!last) return null;
  if (S.caughtUp && S.caughtUp > last) last = S.caughtUp;
  const count = daysBetween(last, today);
  return count >= 5 ? { from: shiftDay(last, 1), to: today, count } : null;
}
// Verdeelt een totaal over de dagen en maakt een uitgave per week, zodat elke week en maand klopt.
export function spreadCatchUp(cents, from, to, base) {
  const chunks = [];
  for (let d = from; d <= to; d = shiftDay(d, 1)) {
    const key = monthOf(d) + '/' + weekAt(d).start, last = chunks[chunks.length - 1];
    if (last && last.key === key) { last.days++; last.date = d; } else chunks.push({ key, days: 1, date: d });
  }
  const days = chunks.reduce((s, c) => s + c.days, 0);
  let past = 0, given = 0;
  return chunks.map((c) => {
    past += c.days;
    const part = Math.round(cents * past / days) - given;
    given += part;
    return { ...base, id: uid(), kind: 'out', cents: part, date: c.date, note: 'Bijgewerkt' };
  }).filter((t) => t.cents > 0);
}

// ---------- omschrijvingen die terugkomen ----------
export function commonNotes(S, kind, max = 5) {
  const seen = new Map();
  for (const t of S.tx) {
    if (t.kind !== kind || !t.note || t.planId || t.yearId || t.note === 'Bijgewerkt') continue;
    const e = seen.get(t.note) || { note: t.note, n: 0, last: '' };
    e.n++;
    if (t.date >= e.last) { e.last = t.date; e.catId = t.catId; }
    seen.set(t.note, e);
  }
  return [...seen.values()].filter((e) => e.n >= 2).sort((a, b) => b.n - a.n).slice(0, max);
}

// ---------- begin en controle ----------
export function emptyState(today) {
  const acc = uid();
  return {
    v: VERSION, theme: 'auto', since: today, ready: false,
    plan: [], goals: [], tx: [], loans: [],
    cats: [['Boodschappen', 'kar', 'groen'], ['Uit eten', 'eten', 'oker'], ['Vrije tijd', 'spel', 'paars'], ['Vervoer', 'trein', 'blauw']]
      .map(([name, icon, color]) => ({ id: uid(), name, icon, color, limits: [] })),
    accounts: [{ id: acc, name: 'Zichtrekening', checks: [] }],
    defaultAcc: acc, dismissed: {}, lastBackup: today,
  };
}

export const isDate = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-\d\d$/.test(s) && dayOf(s) >= 1 && dayOf(s) <= daysIn(monthOf(s));
const isMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const int = Number.isSafeInteger;
// Geeft null als alles klopt, anders een korte reden.
export function problem(S) {
  if (!S || typeof S !== 'object' || S.v !== VERSION) return 'onbekend formaat';
  for (const k of ['plan', 'goals', 'tx', 'cats', 'accounts']) {
    if (!Array.isArray(S[k])) return `${k} ontbreekt`;
    const ids = new Set();
    for (const x of S[k]) {
      if (!x || typeof x.id !== 'string' || ids.has(x.id)) return `fout in ${k}`;
      ids.add(x.id);
    }
  }
  if (S.loans != null) {
    if (!Array.isArray(S.loans)) return 'fout in leningen';
    const ids = new Set();
    for (const l of S.loans) { if (!l || typeof l.id !== 'string' || ids.has(l.id) || !['lent', 'borrowed'].includes(l.dir)) return 'fout in leningen'; ids.add(l.id); }
  }
  if (S.yearly != null) {
    if (!Array.isArray(S.yearly)) return 'fout in de jaarkosten';
    const ids = new Set();
    for (const y of S.yearly) {
      if (!y || typeof y.id !== 'string' || ids.has(y.id) || typeof y.name !== 'string' || !Array.isArray(y.versions) || !y.versions.length
        || y.versions.some((v) => !v || !isMonth(v.from) || !isDate(v.due) || !int(v.cents) || v.cents <= 0)) return 'fout in de jaarkosten';
      ids.add(y.id);
    }
  }
  if (!S.accounts.some((a) => a.id === S.defaultAcc && !a.archived)) return 'standaardrekening ontbreekt';
  if (!S.dismissed || typeof S.dismissed !== 'object') return 'instellingen ontbreken';
  for (const t of S.tx) {
    if (t.kind === 'loan' && (!(S.loans || []).some((l) => l.id === t.loanId) || !['in', 'out'].includes(t.flow))) return 'fout in een lening';
    if (!['out', 'refund', 'in', 'deposit', 'save', 'move', 'loan'].includes(t.kind) || !int(t.cents) || t.cents <= 0 || !isDate(t.date) || typeof t.created !== 'string') return 'fout in een transactie';
  }
  for (const x of S.plan) {
    if (!['income', 'cost', 'deposit', 'saving'].includes(x.type) || typeof x.name !== 'string' || !Array.isArray(x.versions)
      || x.versions.some((v) => !isMonth(v.from) || (v.to && !isMonth(v.to)) || !int(v.cents) || v.cents < 0)) return 'fout in het plan';
    if (Object.values(x.ex || {}).some((c) => c !== null && !int(c))) return 'fout in het plan';
  }
  for (const c of S.cats) if (typeof c.name !== 'string' || (c.limits || []).some((l) => !isMonth(l.from) || (l.cents !== null && !int(l.cents)))) return 'fout in een categorie';
  for (const g of S.goals) if (typeof g.name !== 'string' || !int(g.target) || (g.by != null && !isMonth(g.by))) return 'fout in een spaardoel';
  for (const a of S.accounts) if (typeof a.name !== 'string' || !Array.isArray(a.checks) || a.checks.some((c) => !int(c.cents) || !isDate(c.date) || typeof c.at !== 'string')) return 'fout in een rekening';
  return null;
}
