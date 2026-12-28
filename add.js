// Alles wat je noteert: uitgave, ontvangen, storting, sparen. Ook bijwerken na een pauze.
import { html, useContext, useEffect, useState } from './vendor/preact-htm.js';
import * as L from './logic.js';
import { App } from './context.js';
import { BAD, CatIcon, Field, Icon, Money, Segments, Sheet, Switch, badAmount, dayName, eur, monthName, plain } from './parts.js';

const KINDS = [['out', 'Uitgave'], ['in', 'Ontvangen'], ['deposit', 'Storting'], ['save', 'Sparen']];
const DONE = { out: 'Uitgave bewaard', refund: 'Terugbetaling bewaard', in: 'Ontvangst bewaard', deposit: 'Storting bewaard', save: 'Gespaard' };

export const CatChips = ({ S, value, onChange, onNew }) => html`<div class="chips" role="group" aria-label="Categorie">
  ${S.cats.filter((c) => !c.archived || c.id === value).map((c) => html`<button key=${c.id} class=${'chip c-' + c.color} aria-pressed=${c.id === value} onClick=${() => onChange(c.id === value ? null : c.id)}><${CatIcon} cat=${c} size=${19} />${c.name}</button>`)}
  ${onNew && html`<button class="chip tekst nieuw" onClick=${onNew}>+ Nieuwe</button>`}
</div>`;

export function AddSheet({ tx, kind: startKind, catId: startCat, date: startDate, goalId: startGoal, planId: startPlan, yearId: startYear }) {
  const { S, today, act, open, close } = useContext(App);
  const [kind, setKind] = useState(tx ? (tx.kind === 'refund' ? 'in' : tx.kind) : startKind || 'out');
  const [amt, setAmt] = useState(tx ? plain(tx.cents) : '');
  const [catId, setCat] = useState(tx ? tx.catId || null : startCat || null);
  const [date, setDate] = useState(tx ? tx.date : startDate || today);
  const [note, setNote] = useState((tx && tx.note) || '');
  const [acc, setAcc] = useState(tx ? tx.acc || '' : S.defaultAcc);
  const [spread, setSpread] = useState(!!(tx && tx.spread));
  const [more, setMore] = useState(!!tx || !!startDate);
  const [err, setErr] = useState('');
  const month = L.monthOf(date || today);
  const wages = S.plan.filter((x) => x.type === 'income' && ((L.versionAt(x, month) && L.estAt(x, month)) || (tx && tx.planId === x.id)));
  const goals = S.goals.filter((g) => !g.archived || (tx && tx.goalId === g.id));
  const [source, setSource] = useState(tx ? (tx.kind === 'refund' ? 'refund' : tx.planId || 'other') : startPlan || (wages[0] ? wages[0].id : 'other'));
  const [goalId, setGoal] = useState(tx ? tx.goalId : startGoal || (goals[0] && goals[0].id));
  const [yearId, setYear] = useState((tx && tx.yearId) || startYear || '');
  const years = (S.yearly || []).map((y) => ({ y, s: L.yearlyAt(S, y, month) })).filter(({ y, s }) => (s.started && (!s.ended || s.closed)) || (tx && tx.yearId === y.id));
  const year = kind === 'out' && (years.find(({ y }) => y.id === yearId) || {}).y;
  const real = kind === 'in' && source === 'refund' ? 'refund' : kind;
  const planned = kind === 'deposit' ? S.plan.find((x) => x.type === 'deposit' && L.versionAt(x, month)) : kind === 'in' ? wages.find((x) => x.id === source) : year || null;
  const [doneFlag, setDone] = useState(null);
  const done = doneFlag != null ? doneFlag : planned && planned.closed && month in planned.closed ? planned.closed[month] : kind === 'in' || !!year;

  const cents = L.parseAmount(amt) || 0;
  const status = L.weekStatus(S, today);
  const canSpread = real === 'out' && !year && !(tx && tx.planId) && month === status.month && !status.lastWeek;
  const bigNow = canSpread && !tx && cents > status.left && cents > 0;

  const press = (k) => {
    setErr('');
    setAmt((a) => {
      if (k === 'wis') return a.slice(0, -1);
      if (k === ',') return a.includes(',') ? a : (a || '0') + ',';
      if (/,\d\d$/.test(a) || a.replace(/,.*/, '').length >= 6 && !a.includes(',')) return a;
      return a === '0' ? k : a + k;
    });
  };
  useEffect(() => {
    const key = (e) => {
      if (/^(INPUT|SELECT)$/.test(document.activeElement.tagName)) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === ',' || e.key === '.') press(',');
      else if (e.key === 'Backspace') press('wis');
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const save = () => {
    if (cents <= 0) return setErr('Vul eerst een bedrag in.');
    if (!date || date > today) return setErr('Kies een datum tot en met vandaag. Een latere kost zet je in Plan.');
    if (kind === 'save' && !goalId) return setErr('Kies een spaardoel.');
    const t = { id: tx ? tx.id : L.uid(), created: tx ? tx.created : new Date().toISOString(), kind: real, cents, date };
    if (acc) t.acc = acc;
    if (note.trim()) t.note = note.trim();
    if (real === 'out' || real === 'refund') { if (catId) t.catId = catId; }
    if (tx && tx.noBal) t.noBal = true;
    if (real === 'out') { if (year) { t.yearId = year.id; delete t.catId; } else if (tx && tx.planId) t.planId = tx.planId; else if (spread && canSpread) t.spread = true; }
    if (real === 'in' && source !== 'other') t.planId = source;
    if (real === 'save') { t.goalId = goalId; const g = S.goals.find((x) => x.id === goalId); if (acc && g) t.toAcc = g.acc; }
    const ok = act((s) => {
      const i = s.tx.findIndex((x) => x.id === t.id);
      if (i >= 0) s.tx[i] = t; else s.tx.push(t);
      if (tx) L.reopen(s, tx);
      if (planned) { const p = (year ? s.yearly : s.plan).find((x) => x.id === planned.id); p.closed = { ...p.closed, [month]: !!done }; }
    }, tx ? 'Aangepast' : DONE[real]);
    if (ok) close();
  };
  const remove = () => { if (act((s) => { s.tx = s.tx.filter((x) => x.id !== tx.id); L.reopen(s, tx); }, 'Verwijderd')) close(); };
  const notes = !tx && !year && (real === 'out' || real === 'refund') ? L.commonNotes(S, 'out') : [];

  return html`<${Sheet} title=${tx ? 'Aanpassen' : 'Noteren'} onClose=${close}>
    ${!tx && html`<${Segments} label="Soort" options=${KINDS} value=${kind} onChange=${(k) => { setKind(k); setErr(''); setDone(null); }} />`}
    <div class=${'bedrag num' + (amt ? '' : ' leegte')} aria-live="polite">€ ${amt || '0'}</div>
    ${kind === 'in' && html`<div class="chips" role="group" aria-label="Wat ontving je?">
      ${wages.map((w) => html`<button key=${w.id} class="chip tekst" aria-pressed=${source === w.id} onClick=${() => setSource(w.id)}>${w.name}</button>`)}
      <button class="chip tekst" aria-pressed=${source === 'refund'} onClick=${() => setSource('refund')}>Terugbetaling</button>
      <button class="chip tekst" aria-pressed=${source === 'other'} onClick=${() => setSource('other')}>Iets anders</button></div>`}
    ${year && html`<p class="uitleg" style="text-align:center;margin-bottom:14px">Uit het potje ${year.name}, niet uit je weekbedrag.</p>`}
    ${(real === 'out' || real === 'refund') && !year && html`<${CatChips} S=${S} value=${catId} onChange=${setCat} onNew=${() => open('catEdit', { onDone: setCat })} />`}
    ${kind === 'save' && (goals.length ? html`<div class="chips" role="group" aria-label="Spaardoel">${goals.map((g) => html`<button key=${g.id} class="chip tekst" aria-pressed=${goalId === g.id} onClick=${() => setGoal(g.id)}>${g.name}</button>`)}</div>`
      : html`<button class="knop stil" onClick=${() => open('goal', {})}>Maak een spaardoel</button>`)}
    <div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'wis'].map((k) => html`<button key=${k} onClick=${() => press(k)} aria-label=${k === 'wis' ? 'Wissen' : k === ',' ? 'Komma' : k}>${k === 'wis' ? html`<${Icon} name="wis" size=${26} />` : k}</button>`)}</div>
    ${notes.length > 0 && html`<div class="notes" aria-label="Eerder gebruikt">${notes.map((n) => html`<button key=${n.note} onClick=${() => { setNote(n.note); if (n.catId) setCat(n.catId); }}>${n.note}</button>`)}</div>`}
    ${planned && html`<${Switch} label=${year ? 'Alles is betaald' : `Dit was alles voor ${monthName(month)}`} hint=${year ? (done ? 'Het potje sluit. Wat over is, komt vrij.' : 'De rest blijft opzij staan.') : done ? 'De schatting telt dan niet meer mee.' : `De schatting van ${eur(L.plannedAmount(planned, month))} blijft meetellen.`} on=${!!done} onChange=${setDone} />`}
    ${(bigNow || spread || (more && canSpread)) && html`<${Switch} label="Uitsmeren over de rest van de maand" hint="Dan zakt niet alleen het bedrag van deze week." on=${spread} onChange=${setSpread} />`}
    <${Field} label="Omschrijving"><input value=${note} maxlength="80" autocomplete="off" placeholder="Bv. boek van vriend, café Den Hoek" onInput=${(e) => setNote(e.target.value)} /><//>
    ${more ? html`<div>
      <div class="twee"><${Field} label="Datum"><input type="date" value=${date} max=${today} onInput=${(e) => { setDate(e.target.value); setErr(''); }} /><//>
      <${Field} label=${real === 'in' || real === 'refund' ? 'Naar rekening' : 'Van rekening'}><select value=${acc} onChange=${(e) => setAcc(e.target.value)}>
        ${!acc && html`<option value="">Niet gekoppeld</option>`}${S.accounts.filter((a) => !a.archived || a.id === acc).map((a) => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select><//></div>
      ${kind === 'out' && years.length > 0 && !(tx && tx.planId) && html`<${Field} label="Hoort bij een jaarkost"><select value=${year ? year.id : ''} onChange=${(e) => { setYear(e.target.value); setDone(null); }}><option value="">Nee, gewone uitgave</option>${years.map(({ y }) => html`<option key=${y.id} value=${y.id}>${y.name}</option>`)}</select><//>`}
    </div>` : html`<button class="knop kaal" onClick=${() => setMore(true)}>Meer: datum, rekening</button>`}
    <div class="vast"><div class="fout" role="alert">${err}</div><button class="knop" onClick=${save}>Bewaar</button></div>
    ${tx && html`<button class="knop kaal" onClick=${remove}>Verwijderen</button>`}
  <//>`;
}

export function CatchUpSheet() {
  const { S, today, act, open, close } = useContext(App);
  const missed = L.missedDays(S, today);
  const [cents, setCents] = useState(null);
  const [err, setErr] = useState('');
  if (!missed) return html`<${Sheet} title="Bijwerken" onClose=${close}><p>Alles is bijgewerkt.</p><//>`;
  const save = () => {
    if (badAmount()) return setErr(BAD);
    if (!cents) return setErr('Vul een bedrag in, of kies "Niets uitgegeven".');
    if (act((s) => { s.tx.push(...L.spreadCatchUp(cents, missed.from, missed.to, { created: new Date().toISOString(), acc: s.defaultAcc })); }, 'Bijgewerkt')) close();
  };
  return html`<${Sheet} title="Bijwerken" onClose=${close}>
    <p style="margin-bottom:16px">De laatste notitie is van voor ${dayName(missed.from, { weekday: 'long', day: 'numeric', month: 'long' })}. Een totaal is genoeg; de app verdeelt het over die ${missed.count} dagen.</p>
    <${Money} label="Samen uitgegeven, ongeveer" value=${null} onChange=${(c) => { setCents(c); setErr(''); }} />
    <div class="fout" role="alert">${err}</div>
    <button class="knop" onClick=${save}>Bewaar totaal</button>
    <button class="knop stil" onClick=${() => { close(); open('add', { date: missed.from }); }}>Apart noteren</button>
    <button class="knop kaal" onClick=${() => { if (act((s) => { s.caughtUp = today; }, 'Bijgewerkt')) close(); }}>Niets uitgegeven</button>
  <//>`;
}
