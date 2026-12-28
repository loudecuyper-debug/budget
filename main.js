// Start van de app, de tabs Nu en Uitgaven, en het beheer van panelen.
import { html, render, useContext, useEffect, useRef, useState } from './vendor/preact-htm.js';
import * as L from './logic.js';
import * as store from './store.js';
import { App } from './context.js';
import { CatIcon, Icon, Row, Sheet, dayName, eur, monthName } from './parts.js';
import { AddSheet, CatchUpSheet } from './add.js';
import { AccountSheet, CatEditSheet, GoalSheet, LoanSheet, LoanView, MoveSheet, PlanSheet, PlanView, YearlySheet } from './plan.js';
import { BackupSheet, BeginSheet, MigrateSheet, RestoreSheet, Welcome } from './start.js';

// ---------- Nu ----------
function Ring({ w, onClick }) {
  const R = 102, C = 2 * Math.PI * R, part = w.budget > 0 ? Math.min(1, w.left / w.budget) : 0;
  const text = eur(w.left, true);
  return html`<button class="ring" onClick=${onClick} aria-label=${`Vrij deze week: ${eur(w.left)} van ${eur(w.budget)}. Toon de berekening.`}>
    <svg viewBox="0 0 224 224" aria-hidden="true"><circle cx="112" cy="112" r=${R} />
      ${part > 0 && html`<circle class="fill" cx="112" cy="112" r=${R} stroke-dasharray=${C} stroke-dashoffset=${C * (1 - part)} />`}</svg>
    <span class="ring-in"><small>Vrij deze week</small><span class=${'num' + (text.length > 6 ? ' lang' : '')}>${text}</span><small>van ${eur(w.budget, true)}</small></span>
  </button>`;
}

function Prompt() {
  const { S, today, act, open } = useContext(App);
  const month = L.monthOf(today), name = monthName(month);
  const hidden = (k) => S.dismissed[k] && L.daysBetween(S.dismissed[k], today) < 7;
  const later = (k) => html`<button class="kaal" onClick=${() => act((s) => { s.dismissed[k] = today; })}>Later</button>`;
  const wage = S.plan.find((x) => x.type === 'income' && L.estAt(x, month) && !(x.closed && x.closed[month]) && L.plannedAmount(x, month) > 0
    && !L.linkedTx(S, x, month).length && L.onDay(month, L.versionAt(x, month).day) <= today && !hidden('loon-' + x.id));
  if (wage) {
    const cents = L.plannedAmount(wage, month), date = L.onDay(month, L.versionAt(wage, month).day);
    return html`<div class="prompt"><b>${wage.name} van ${name}: kwam ${eur(cents)} binnen?</b><div class="prompt-btns">
      <button class="vol" onClick=${() => act((s) => {
        s.tx.push({ id: L.uid(), kind: 'in', cents, date, created: new Date().toISOString(), acc: s.defaultAcc, planId: wage.id });
        const p = s.plan.find((x) => x.id === wage.id); p.closed = { ...p.closed, [month]: true };
      }, 'Loon bewaard')}>Klopt</button>
      <button onClick=${() => open('add', { kind: 'in', planId: wage.id, date })}>Ander bedrag</button>${later('loon-' + wage.id)}</div></div>`;
  }
  const bill = (S.yearly || []).map((y) => ({ y, s: L.yearlyAt(S, y, month) })).find(({ y, s }) => s.started && !s.ended && s.due <= today && !hidden('jaar-' + y.id));
  if (bill) {
    const { y, s } = bill, shut = (x) => { const z = x.yearly.find((q) => q.id === y.id); return (m) => { z.closed = { ...z.closed, [m]: true }; }; };
    return s.paid > 0 ? html`<div class="prompt"><b>${y.name}: is alles betaald?</b>Er staat nog ${eur(s.pot)} opzij.<div class="prompt-btns">
      <button class="vol" onClick=${() => act((x) => shut(x)(month), 'Afgerond')}>Ja, rond af</button><button onClick=${() => open('add', { yearId: y.id })}>Nog iets noteren</button>${later('jaar-' + y.id)}</div></div>`
      : html`<div class="prompt"><b>${y.name}: is de ${eur(s.cents)} betaald?</b>Het staat al opzij, je weekbedrag verandert niet.<div class="prompt-btns">
      <button class="vol" onClick=${() => act((x) => {
        x.tx.push({ id: L.uid(), kind: 'out', cents: s.cents, date: s.due, created: new Date().toISOString(), acc: x.defaultAcc, yearId: y.id });
        shut(x)(L.monthOf(s.due));
      }, 'Betaling bewaard')}>Klopt</button><button onClick=${() => open('add', { yearId: y.id })}>Ander bedrag</button>${later('jaar-' + y.id)}</div></div>`;
  }
  const missed = L.missedDays(S, today);
  if (missed && !hidden('bij')) return html`<div class="prompt"><b>Iets bij te werken?</b>De laatste notitie is van ${missed.count} dagen geleden.<div class="prompt-btns"><button class="vol" onClick=${() => open('catchup', {})}>Bijwerken</button>${later('bij')}</div></div>`;
  if (L.daysBetween(S.lastBackup || today, today) >= 30 && !hidden('backup')) return html`<div class="prompt"><b>Je laatste back-up is meer dan 30 dagen oud.</b><div class="prompt-btns"><button class="vol" onClick=${() => open('backup', {})}>Back-up maken</button>${later('backup')}</div></div>`;
  return null;
}

function NowView() {
  const { S, today, open } = useContext(App);
  const w = L.weekStatus(S, today), name = monthName(w.month);
  const end = L.onDay(w.month, w.week.end);
  const days = Array.from({ length: w.length }, (_, i) => w.week.start + i);
  const rows = L.categoryTotals(S, w.month), soon = L.upcoming(S, today);
  const most = Math.max(1, ...rows.map((r) => r.spent));
  // Voor de balk: enkel wat echt geld kostte. Met een categorie zegt een balk niets.
  const parts = rows.filter((r) => r.spent > 0), sum = parts.reduce((s, r) => s + r.spent, 0);
  const note = w.short > 0 ? `In ${name} is er ${eur(w.short)} meer gepland en uitgegeven dan er binnenkomt.`
    : w.over > 0 ? `De ${eur(w.over)} extra is verdeeld over de rest van de maand.`
      : `tot en met ${dayName(end)}${w.plan.estimated ? ', met geschat loon' : ''}`;
  return html`<header class="top"><h1 class="sr">Nu</h1><${Ring} w=${w} onClick=${() => open('calc', {})} />
      <p class="ring-note">${note}</p>
      <div class=${'days' + (days.length > 7 ? ' veel' : '')}>${days.map((d) => {
        const date = L.onDay(w.month, d), future = d > w.day, spent = w.perDay[d] || 0;
        const inner = html`<i>${future ? '' : eur(spent, true).replace('€ ', '')}</i>${dayName(date, { weekday: 'short' }).slice(0, 2)}`;
        return future ? html`<div key=${d} class="day straks">${inner}</div>`
          : html`<button key=${d} class=${'day' + (d === w.day ? ' nu' : '')} aria-label=${`${dayName(date)}: ${eur(spent)} uitgegeven. Noteer een uitgave.`} onClick=${() => open('add', d === w.day ? {} : { date })}>${inner}</button>`;
      })}</div></header>
    <main class="panel">
      <${Prompt} />
      <div class="kop"><h2>Waar het naartoe ging</h2><small>in ${name}</small></div>
      ${parts.length > 1 && html`<div class="verdeling" aria-hidden="true">${parts.map((r) => html`<i key=${r.cat ? r.cat.id : 'geen'} class=${'c-' + (r.cat ? r.cat.color : 'steen')} style=${`flex-grow:${r.spent / sum}`}>${r.spent / sum >= .12 && html`<${CatIcon} cat=${r.cat} size=${18} />`}</i>`)}</div>`}
      ${rows.length ? rows.map((r) => {
        const base = r.limit != null ? Math.max(r.limit, 1) : most, rest = r.limit == null ? 0 : r.limit - r.spent;
        const width = Math.max(0, Math.min(100, r.spent / base * 100));
        return html`<button key=${r.cat ? r.cat.id : 'geen'} class=${'cat c-' + (r.cat ? r.cat.color : 'steen')} onClick=${() => open('cat', { id: r.cat ? r.cat.id : null })}><i style=${`width:${width}%`}></i>
          <${CatIcon} cat=${r.cat} /><span class="cat-name">${r.cat ? r.cat.name : 'Zonder categorie'}${r.limit != null && html`<small>${rest >= 0 ? `nog ${eur(rest)} van ${eur(r.limit)}` : `${eur(-rest)} boven de limiet van ${eur(r.limit)}`}</small>`}</span><span class="num">${eur(r.spent)}</span></button>`;
      }) : html`<div class="leeg">Nog geen uitgaven in ${name}.</div>`}
      ${soon.length > 0 && html`<div class="lijst" style="margin-top:18px"><${Row} title="Komt nog" sub=${`${soon.length} ${soon.length === 1 ? 'kost' : 'kosten'}, al afgetrokken`} value=${eur(soon.reduce((s, x) => s + x.cents, 0))} onClick=${() => open('soon', {})} /></div>`}
    </main>`;
}

function CalcSheet() {
  const { S, today, close } = useContext(App);
  const w = L.weekStatus(S, today), p = w.plan, line = (a, b, cls = '') => html`<div class=${'som ' + cls}><span>${a}</span><b>${b}</b></div>`;
  return html`<${Sheet} title="Zo is het berekend" onClose=${close}>
    <div class="blok">${line(p.estimated ? 'Inkomen, deels geschat' : 'Inkomen', eur(p.income))}${line('Vaste kosten', eur(-p.cost))}${line('Gemeenschappelijke rekening', eur(-p.deposit))}${line('Sparen', eur(-p.saving))}${p.yearly !== 0 && line(p.yearly > 0 ? 'Opzij voor jaarkosten' : 'Vrijgekomen van jaarkosten', eur(-p.yearly))}${line(`Vrij in ${monthName(w.month)}`, eur(p.free), 'lijn')}</div>
    <div class="blok">${w.before !== 0 && line('Eerder deze maand uitgegeven', eur(-w.before))}${w.spread !== 0 && line('Uitgesmeerde uitgaven', eur(-w.spread))}${line(`Over voor ${w.remaining} dagen`, eur(w.pool), w.before || w.spread ? 'lijn' : '')}${line(`Deze week, ${w.length} dagen`, eur(w.budget))}</div>
    <div class="blok">${line('Deze week uitgegeven', eur(-w.spent))}${line('Nog vrij', eur(w.left), 'lijn groot')}</div>
  <//>`;
}
function SoonSheet() {
  const { S, today, open, close } = useContext(App);
  return html`<${Sheet} title=${`Komt nog in ${monthName(L.monthOf(today))}`} onClose=${close}><div class="lijst">${L.upcoming(S, today).map((x) => html`<${Row} key=${x.id} title=${x.name} sub=${dayName(x.date)} value=${eur(x.cents)} onClick=${() => open(x.yearId ? 'yearly' : 'plan', { id: x.id })} />`)}</div>
    <p class="uitleg">Deze kosten zijn al van je weekbedrag afgetrokken.</p><//>`;
}

// ---------- notities ----------
function TxRow({ t }) {
  const { S, open } = useContext(App);
  const cat = S.cats.find((c) => c.id === t.catId), acc = (id) => (S.accounts.find((a) => a.id === id) || {}).name;
  const plan = S.plan.find((x) => x.id === t.planId), goal = S.goals.find((g) => g.id === t.goalId), loan = (S.loans || []).find((l) => l.id === t.loanId), year = (S.yearly || []).find((y) => y.id === t.yearId);
  const info = {
    out: [year ? year.name : t.yearId ? 'Jaarkost' : cat ? cat.name : t.planId ? 'Vaste kost' : 'Zonder categorie', cat],
    refund: ['Terugbetaling', cat], in: [plan ? plan.name : 'Ontvangen', { icon: 'in' }], deposit: ['Gemeenschappelijke rekening', { icon: 'samen' }],
    save: [goal ? goal.name : 'Sparen', { icon: 'spaar' }], move: [`${acc(t.acc)} naar ${acc(t.toAcc)}`, { icon: 'wissel' }],
    loan: [loan ? loan.name : 'Lening', { icon: 'wissel' }],
  }[t.kind];
  const extra = [t.note ? info[0] : t.kind === 'refund' && cat ? cat.name : t.kind === 'save' ? 'Gespaard' : t.kind === 'move' ? 'Verplaatst' : t.kind === 'deposit' ? 'Storting' : t.kind === 'loan' ? L.loanLabel(loan, t) : null, t.planId && t.kind === 'out' && cat ? 'Vaste kost' : null, t.yearId ? 'Jaarkost' : null, t.spread ? 'Uitgesmeerd' : null].filter(Boolean).join(' · ');
  return html`<${Row} title=${t.note || info[0]} sub=${extra} value=${(t.kind === 'in' || t.kind === 'refund' || (t.kind === 'loan' && t.flow === 'in') ? '+ ' : '') + eur(t.cents)} icon=${html`<${CatIcon} cat=${info[1]} size=${20} />`} color=${cat ? cat.color : 'steen'}
    onClick=${() => (t.kind === 'loan' ? open('loan', { id: t.loanId }) : open(t.kind === 'move' ? 'move' : 'add', { tx: t }))} />`;
}
function TxList({ list, year }) {
  const days = [];
  for (const t of [...list].sort((a, b) => (a.date === b.date ? (a.created < b.created ? 1 : -1) : a.date < b.date ? 1 : -1))) {
    const d = days[days.length - 1];
    if (d && d.date === t.date) d.items.push(t); else days.push({ date: t.date, items: [t] });
  }
  return days.map((d) => html`<section key=${d.date}><div class="dagkop">${dayName(d.date, { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) })}</div><div class="lijst">${d.items.map((t) => html`<${TxRow} key=${t.id} t=${t} />`)}</div></section>`);
}

function SpendView() {
  const { S, today, open } = useContext(App);
  const now = L.monthOf(today), [back, setBack] = useState(0), [q, setQ] = useState('');
  const month = L.shiftMonth(now, -back), prev = L.shiftMonth(month, -1);
  const until = back === 0 ? L.dayOf(today) : 31;
  const total = L.spentUntil(S, month), before = L.spentUntil(S, prev, until), diff = L.spentUntil(S, month, until) - before;
  const search = q.trim().toLowerCase();
  const text = (t) => [t.note, (S.cats.find((c) => c.id === t.catId) || {}).name, (S.goals.find((g) => g.id === t.goalId) || {}).name, (S.plan.find((x) => x.id === t.planId) || {}).name, ((S.yearly || []).find((y) => y.id === t.yearId) || {}).name, ((S.loans || []).find((l) => l.id === t.loanId) || {}).name, { refund: 'terugbetaling', in: 'ontvangen', deposit: 'storting gemeenschappelijke rekening', save: 'sparen gespaard', loan: 'geleend uitgeleend terugbetaald' }[t.kind]].join(' ').toLowerCase();
  const found = search ? S.tx.filter((t) => text(t).includes(search)) : L.txIn(S, month);
  const list = search ? [...found].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 150) : found;
  return html`<header class="top"><div class="maand"><button aria-label="Vorige maand" onClick=${() => setBack(back + 1)}><${Icon} name="terug" /></button><h1>${monthName(month, month.slice(0, 4) !== now.slice(0, 4))}</h1><button aria-label="Volgende maand" disabled=${back === 0} onClick=${() => setBack(back - 1)}><${Icon} name="verder" /></button></div>
      <div style="text-align:center"><div class="num groot-num">${eur(total)}</div><small>uitgegeven${before > 0 ? `, ${diff === 0 ? 'evenveel als' : `${eur(Math.abs(diff))} ${diff > 0 ? 'meer' : 'minder'} dan`} ${monthName(prev)}${back === 0 ? ` tot dag ${Math.min(until, L.daysIn(prev))}` : ''}` : ''}</small>
      <button class="jaar-link" onClick=${() => open('year', { year: month.slice(0, 4) })}>Jaaroverzicht ${month.slice(0, 4)}</button></div></header>
    <main class="panel"><div class="zoek"><${Icon} name="zoek" /><input type="search" value=${q} placeholder="Zoek in alle maanden" aria-label="Zoek in alle maanden" onInput=${(e) => setQ(e.target.value)} /></div>
      ${list.length ? html`<${TxList} list=${list} year=${!!search} />` : html`<div class="leeg" style="margin-top:14px">${search ? 'Niets gevonden.' : `Nog niets genoteerd in ${monthName(month)}.`}</div>`}
      ${found.length > list.length && html`<p class="uitleg">De ${list.length} nieuwste van ${found.length} resultaten.</p>`}
    </main>`;
}

function CatSheet({ id }) {
  const { S, today, open, close } = useContext(App);
  const month = L.monthOf(today), cat = S.cats.find((c) => c.id === id), limit = cat && !cat.archived ? L.limitAt(cat, month) : null;
  const of = (m, until = 31) => L.txIn(S, m).filter((t) => L.catOf(S, t) === id && L.dayOf(t.date) <= until).reduce((s, t) => s + L.spendOf(t), 0);
  const months = [5, 4, 3, 2, 1, 0].map((n) => L.shiftMonth(month, -n)), sums = months.map((m) => of(m)), most = Math.max(1, ...sums);
  const spent = sums[5], prev = of(months[4], L.dayOf(today)), list = L.txIn(S, month).filter((t) => L.catOf(S, t) === id && L.spendOf(t));
  return html`<${Sheet} title=${cat ? cat.name : 'Zonder categorie'} onClose=${close}>
    <div class=${'blok c-' + (cat ? cat.color : 'steen')}><div class="num groot-num" style="margin-top:0">${eur(spent)}</div><small>in ${monthName(month)}${prev > 0 ? `, vorige maand ${eur(prev)} tot dezelfde dag` : ''}</small>
      ${limit != null && html`<div class="bar-limiet"><i style=${`width:${Math.max(0, Math.min(100, spent / Math.max(limit, 1) * 100))}%`}></i></div><small>${spent <= limit ? `Nog ${eur(limit - spent)} van ${eur(limit)}` : `${eur(spent - limit)} boven de limiet van ${eur(limit)}`}. Je weekbedrag blijft de grens.</small>`}
      ${sums.slice(0, 5).some((x) => x > 0) && html`<div class="trend">${months.map((m, i) => html`<div key=${m} class=${i === 5 ? 'nu' : ''}><span>${eur(sums[i], true).replace('€ ', '')}</span><i style=${`height:${Math.max(4, sums[i] / most * 76)}px`}></i>${dayName(m + '-01', { month: 'short' }).slice(0, 3)}</div>`)}</div>`}</div>
    ${(!cat || !cat.archived) && html`<button class="knop" onClick=${() => open('add', { catId: id })}>Uitgave toevoegen</button>`}
    ${cat && !cat.archived && html`<button class="knop stil" onClick=${() => open('catEdit', { id })}>${limit == null ? 'Aanpassen of limiet zetten' : 'Aanpassen'}</button>`}
    <${TxList} list=${list} />
  <//>`;
}

function YearSheet({ year: start }) {
  const { S, today, open, close } = useContext(App);
  const now = today.slice(0, 4), oldest = S.tx.reduce((y, t) => (t.date.slice(0, 4) < y ? t.date.slice(0, 4) : y), now);
  const [year, setYear] = useState(start || now);
  const y = L.yearOverview(S, year, today), most = Math.max(1, ...y.sums), top = Math.max(1, ...y.cats.map((r) => r.spent)), gross = y.cats.reduce((s, r) => s + Math.max(0, r.spent), 0);
  const peak = y.sums.indexOf(Math.max(...y.sums));
  return html`<${Sheet} title="Jaaroverzicht" onClose=${close}>
    <div class="jaar-nav"><button aria-label="Vorig jaar" disabled=${year <= oldest} onClick=${() => setYear(String(+year - 1))}><${Icon} name="terug" /></button><b>${year}</b><button aria-label="Volgend jaar" disabled=${year >= now} onClick=${() => setYear(String(+year + 1))}><${Icon} name="verder" /></button></div>
    ${!y.cats.length && !y.saved ? html`<div class="leeg">Niets genoteerd in ${year}.</div>` : html`
    <div class="blok c-groen"><div class="num groot-num" style="margin-top:0">${eur(y.total)}</div><small>uitgegeven in ${year}${y.average ? `, gemiddeld ${eur(y.average)} per maand` : ''}</small>
      <div class="trend jaar" aria-hidden="true">${y.months.map((m, i) => html`<div key=${m} class=${m === L.monthOf(today) ? 'nu' : ''}><i style=${`height:${Math.max(4, y.sums[i] / most * 90)}px`}></i>${dayName(m + '-01', { month: 'narrow' })}</div>`)}</div>
      ${y.sums[peak] > 0 && html`<small>Meeste in ${monthName(y.months[peak])}: ${eur(y.sums[peak])}</small>`}</div>
    ${y.saved > 0 && html`<div class="lijst" style="margin-bottom:14px"><${Row} title="Gespaard" value=${eur(y.saved)} /></div>`}
    <div class="kop"><h3>Per categorie</h3></div>
    ${y.cats.map((r) => html`<button key=${r.cat ? r.cat.id : 'geen'} class=${'cat c-' + (r.cat ? r.cat.color : 'steen')} onClick=${() => open('cat', { id: r.cat ? r.cat.id : null })}><i style=${`width:${Math.max(0, r.spent / top * 100)}%`}></i>
      <${CatIcon} cat=${r.cat} /><span class="cat-name">${r.cat ? r.cat.name : 'Zonder categorie'}<small>${r.spent < 0 ? 'Meer terugbetaald dan uitgegeven' : `${Math.round(r.spent / gross * 100)}% van het jaar`}</small></span><span class="num">${eur(r.spent)}</span></button>`)}`}
  <//>`;
}

// ---------- geheel ----------
const SHEETS = { add: AddSheet, catchup: CatchUpSheet, calc: CalcSheet, soon: SoonSheet, cat: CatSheet, year: YearSheet, plan: PlanSheet, goal: GoalSheet, yearly: YearlySheet, catEdit: CatEditSheet, loan: LoanSheet, account: AccountSheet, move: MoveSheet, backup: BackupSheet, begin: BeginSheet, migrate: MigrateSheet, restore: RestoreSheet };
const TABS = [['nu', 'Nu', NowView, 'ring'], ['uit', 'Uitgaven', SpendView, 'lijst'], ['leen', 'Geleend', LoanView, 'wissel'], ['plan', 'Plan', PlanView, 'plan']];

function Root() {
  const [, tick] = useState(0);
  const [tab, setTab] = useState('nu');
  const [sheets, setSheets] = useState([]);
  const [toast, setToast] = useState(null);
  const timer = useRef(), key = useRef(0);
  const S = store.get(), today = store.today();
  useEffect(() => {
    const off = store.subscribe(() => tick((n) => n + 1));
    const wake = () => { if (document.visibilityState === 'visible') store.refresh(); };
    const day = setInterval(() => { if (store.today() !== shown.current) tick((n) => n + 1); }, 30000);
    document.addEventListener('visibilitychange', wake);
    addEventListener('pageshow', wake); addEventListener('storage', wake);
    return () => { off(); clearInterval(day); document.removeEventListener('visibilitychange', wake); removeEventListener('pageshow', wake); removeEventListener('storage', wake); };
  }, []);
  const shown = useRef(today); shown.current = today;
  const dark = S.theme === 'dark' || (S.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]').content = dark ? '#17302A' : '#1F3D33';
  }, [dark]);

  const say = (text, undo) => { clearTimeout(timer.current); setToast({ text, undo }); timer.current = setTimeout(() => setToast(null), undo ? 6000 : 3500); };
  const ctx = {
    S, today,
    act(fn, text) {
      try { const undo = store.update(fn); if (text) say(text, undo); else setToast(null); return true; } catch (e) { console.error(e); say('Dit kon niet bewaard worden. Er is niets veranderd.'); return false; }
    },
    open: (name, props) => { setToast(null); setSheets((l) => [...l, { name, props, key: ++key.current }]); },
    close: () => setSheets((l) => l.slice(0, -1)),
    closeAll: () => setSheets([]),
  };
  const go = (t) => { setTab(t); scrollTo(0, 0); };
  const View = TABS.find((t) => t[0] === tab)[2];
  const bar = toast && html`<div class="toast" role="status"><span>${toast.text}</span>${toast.undo && html`<button onClick=${() => { toast.undo(); setToast(null); }}>Herstel</button>`}</div>`;
  return html`<${App.Provider} value=${{ ...ctx, bar }}>
    ${store.notices.save && html`<div class="balk" role="alert">Bewaren lukt niet op dit toestel. Maak nu een back-up via Plan en sluit de app nog niet.</div>`}
    ${store.notices.load && html`<div class="balk" role="alert">${store.notices.load === 'vorige' ? 'De laatste gegevens waren beschadigd. Je ziet de vorige bewaarde versie.' : 'De bewaarde gegevens zijn niet leesbaar. Ze zijn apart gezet en niet gewist. Open je laatste back-up.'} <button class="link" onClick=${() => { store.notices.load = null; tick((n) => n + 1); }}>Begrepen</button></div>`}
    ${S.ready ? html`<${View} key=${tab} />
      <nav class="nav" aria-label="Hoofdmenu">${TABS.map(([id, name, , icon]) => html`<button key=${id} class="tab" aria-current=${id === tab ? 'page' : null} onClick=${() => go(id)}><${Icon} name=${icon} size=${22} />${name}</button>`)}
        <button class="plus" aria-label="Noteren" onClick=${() => ctx.open('add', {})}><${Icon} name="plus" size=${26} /></button></nav>` : html`<${Welcome} />`}
    ${sheets.map((s) => html`<${SHEETS[s.name]} key=${s.key} ...${s.props} />`)}
    ${sheets.length === 0 && bar}
  <//>`;
}

store.load();
document.documentElement.dataset.theme = store.get().theme === 'dark' ? 'dark' : 'light';
render(html`<${Root} />`, document.getElementById('app'));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('sw.js').catch(() => {});
