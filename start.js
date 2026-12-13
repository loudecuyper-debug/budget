// Eerste keer, back-up en data uit de oude app.
import { html, useContext, useRef, useState } from './vendor/preact-htm.js';
import * as L from './logic.js';
import * as M from './migrate.js';
import * as store from './store.js';
import { App } from './context.js';
import { BAD, Field, Money, Sheet, Switch, badAmount, dayName, eur, monthName } from './parts.js';

function FileButton({ label, cls = 'knop stil' }) {
  const { open } = useContext(App);
  const ref = useRef(), [err, setErr] = useState('');
  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { const r = await store.readBackup(file); setErr(''); open(r.old ? 'migrate' : 'restore', r); } catch (x) { setErr(x.message); }
  };
  return html`<button class=${cls} onClick=${() => ref.current.click()}>${label}</button>
    <input ref=${ref} type="file" accept=".json,application/json" hidden onChange=${pick} />
    ${err && html`<div class="fout" role="alert">${err}</div>`}`;
}

export function Welcome() {
  const { open } = useContext(App);
  const old = store.oldData();
  return html`<header class="top" style="padding-top:calc(env(safe-area-inset-top) + 64px);padding-bottom:40px"><h1 style="font-size:36px">Budget</h1>
      <p style="margin-top:12px;font-size:18px;color:var(--top-mut)">Zie elke week hoeveel je nog kunt uitgeven.</p></header>
    <main class="panel" style="padding-bottom:32px">
      ${old ? html`<button class="knop" onClick=${() => open('migrate', { old })}>Gegevens uit de oude app overnemen</button>
          <button class="knop stil" onClick=${() => open('begin', {})}>Leeg beginnen</button>`
        : html`<button class="knop" onClick=${() => open('begin', {})}>Beginnen</button>`}
      <${FileButton} label="Back-up openen" />
      <p class="uitleg">Een back-up van de oude app werkt ook. Je gegevens blijven op dit toestel.</p>
    </main>`;
}

export function BeginSheet() {
  const { S, today, act, close } = useContext(App);
  const month = L.monthOf(today), week = L.weekAt(today);
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  const set = (k) => (c, empty) => setF((x) => ({ ...x, [k]: empty ? undefined : c }));
  const m = (k, label, hint, neg) => html`<${Money} key=${k} label=${label} hint=${hint} allowNeg=${neg} value=${null} onChange=${set(k)} />`;
  const save = () => {
    if (Object.values(f).some((c) => c === null)) return setErr('Een van de bedragen klopt nog niet.');
    if (!f.wage && !f.income) return setErr('Vul minstens een inkomen in. Een schatting is genoeg.');
    const now = new Date().toISOString();
    const ok = act((s) => {
      const acc = s.defaultAcc;
      const add = (type, name, cents, est, extra) => cents && s.plan.push({ id: L.uid(), type, name, versions: [{ from: month, cents, day: 1, acc, est }], ...extra });
      add('income', 'Loon', f.wage, true);
      add('income', 'Vast inkomen', f.income, false);
      add('cost', 'Vaste kosten', f.cost, false);
      add('deposit', 'Gemeenschappelijke rekening', f.deposit, true);
      if (f.saving) { const g = { id: L.uid(), name: 'Sparen', target: 0, acc }; s.goals.push(g); add('saving', 'Sparen', f.saving, true, { goalId: g.id }); }
      if (f.spent) s.tx.push({ id: L.uid(), kind: 'out', cents: f.spent, date: week.start > 1 ? L.onDay(month, week.start - 1) : today, created: now, acc, note: 'Al uitgegeven voor de start', noBal: true });
      if (f.balance != null) s.accounts[0].checks = [{ at: now, date: today, cents: f.balance }];
      s.ready = true; s.since = today; s.caughtUp = today;
    }, 'Klaar');
    if (ok) close();
  };
  return html`<${Sheet} title="Beginnen" onClose=${close}>
    <p class="uitleg" style="margin:0 4px 16px">Ruwe bedragen zijn genoeg. Alles kan je later aanpassen in Plan.</p>
    ${m('wage', 'Loon per maand, geschat', 'Neem liever iets te laag dan te hoog.')}
    ${m('income', 'Ander vast inkomen per maand')}
    ${m('cost', 'Vaste kosten samen per maand', 'Huur, gsm, verzekering. Opsplitsen kan later.')}
    ${m('deposit', 'Storting op de gemeenschappelijke rekening, geschat')}
    ${m('saving', 'Sparen per maand')}
    ${L.dayOf(today) > 1 && m('spent', `Al uitgegeven in ${monthName(month)}, ongeveer`, 'Zonder je vaste kosten en stortingen.')}
    ${m('balance', 'Saldo op je rekening nu', 'Enkel nodig als je je vermogen wilt volgen.', true)}
    <div class="fout" role="alert">${err}</div><button class="knop" onClick=${save}>Toon mijn weekbedrag</button>
  <//>`;
}

export function MigrateSheet({ old }) {
  const { S, today, act, closeAll, close } = useContext(App);
  const [q, setQ] = useState(() => M.questions(old, today));
  const [err, setErr] = useState('');
  const month = L.monthOf(today);
  const edit = (list, i, data) => setQ((x) => ({ ...x, [list]: x[list].map((y, j) => (j === i ? { ...y, ...data } : y)) }));
  const day = (list, x, i, label) => html`<${Field} label=${label}><input inputmode="numeric" value=${x.day || ''} onInput=${(e) => edit(list, i, { day: Number(e.target.value.replace(/\D/g, '').slice(0, 2)) })} /><//>`;
  const save = () => {
    if ([...q.incomes, ...q.fixed].some((x) => !(x.day >= 1 && x.day <= 31))) return setErr('Kies overal een dag van 1 tot 31.');
    if (badAmount()) return setErr(BAD);
    if (q.accounts.some((a) => a.cents == null)) return setErr('Vul elk saldo in.');
    let r;
    try { r = M.convert(old, q, today, new Date().toISOString()); } catch (e) { return setErr('De oude gegevens konden niet gelezen worden. Er is niets veranderd.'); }
    if (act(store.replace(r.state), r.skipped ? `Overgenomen. ${r.skipped} ongeldige of toekomstige notities overgeslagen` : `${r.state.tx.length} notities overgenomen`)) closeAll();
  };
  return html`<${Sheet} title="Even controleren" onClose=${close}>
    <p class="uitleg" style="margin:0 4px 16px">${old.tx.length} notities en ${old.envelopes.length} potjes gevonden. Potjes worden categorieën, zonder limiet. Je oude gegevens blijven bewaard.${S.ready ? ' Wat nu in de app staat, wordt vervangen.' : ''}</p>
    ${q.incomes.map((x, i) => html`<div class="blok" key=${x.id}><div class="som"><b>${x.name}</b><b>${eur(x.cents)}</b></div>
      <${Switch} label="Wisselt per maand" on=${x.est} onChange=${(est) => edit('incomes', i, { est })} />${day('incomes', x, i, 'Komt binnen op dag')}</div>`)}
    ${q.incomes.length > 0 && q.received.map((x, i) => html`<div class="blok" key=${x.id}><div class="som"><b>${x.name}</b><b>${eur(x.cents)}</b></div>
      <${Field} label=${`Ontvangen op ${dayName(x.date, { day: 'numeric', month: 'long' })}. Hoort dit bij je maandinkomen?`}><select value=${x.planId} onChange=${(e) => edit('received', i, { planId: e.target.value })}><option value="">Nee, iets extra</option>${q.incomes.map((w) => html`<option key=${w.id} value=${w.id}>Ja, ${w.name}</option>`)}</select><//></div>`)}
    ${q.fixed.map((x, i) => html`<div class="blok" key=${x.id}><div class="som"><b>${x.name}</b><b>${eur(x.cents)}</b></div>
      <${Switch} label="Storting op gemeenschappelijke rekening" on=${x.deposit} onChange=${(deposit) => edit('fixed', i, { deposit })} />${!x.deposit && day('fixed', x, i, 'Gaat af op dag')}</div>`)}
    ${q.accounts.map((x, i) => html`<${Money} key=${x.id} label=${`Saldo van ${x.name} volgens je bank`} value=${x.cents} allowNeg=${true} onChange=${(cents) => edit('accounts', i, { cents })} />`)}
    ${q.accounts.length > 1 && q.goals.map((x, i) => html`<${Field} key=${x.id} label=${`Waar staat het geld voor ${x.name}?`}><select value=${x.acc} onChange=${(e) => edit('goals', i, { acc: e.target.value })}>${q.accounts.map((a) => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select><//>`)}
    <div class="fout" role="alert">${err}</div><button class="knop" onClick=${save}>Overnemen</button>
  <//>`;
}

export function RestoreSheet({ data }) {
  const { act, close, closeAll } = useContext(App);
  const dates = data.tx.map((t) => t.date).sort();
  return html`<${Sheet} title="Terugzetten" onClose=${close}>
    <div class="blok"><div class="som"><span>Notities</span><b>${data.tx.length}</b></div>
      ${dates.length > 0 && html`<div class="som"><span>Laatste notitie</span><b>${dayName(dates[dates.length - 1], { day: 'numeric', month: 'long', year: 'numeric' })}</b></div>`}</div>
    <p class="uitleg" style="margin-bottom:16px">Dit vervangt alles wat nu in de app staat. Terugkeren kan daarna via Plan, Back-up.</p>
    <button class="knop" onClick=${() => { if (act(store.replace(data), 'Teruggezet')) closeAll(); }}>Vervang alles</button>
  <//>`;
}

export function BackupSheet() {
  const { close, open } = useContext(App);
  const [err, setErr] = useState(''), before = store.beforeImport();
  const make = () => store.shareBackup().then((ok) => setErr(ok ? 'Back-up gemaakt. Kijk na of het bestand in Bestanden staat.' : ''), () => setErr('De back-up is niet gelukt. Probeer opnieuw.'));
  return html`<${Sheet} title="Back-up" onClose=${close}>
    <p style="margin-bottom:16px">Je gegevens staan enkel op dit toestel. Verwijder je het icoon van je beginscherm, dan zijn ze weg. Een back-up in Bestanden beschermt je daartegen.</p>
    <button class="knop" onClick=${make}>Back-up maken</button>
    <${FileButton} label="Back-up openen" />
    ${before && html`<button class="knop kaal" onClick=${() => open('restore', { data: before })}>Terug naar voor de laatste import</button>`}
    <div class="fout" role="status">${err}</div>
  <//>`;
}
