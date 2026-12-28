// Tab Plan en de panelen om plan, categorieen, doelen en rekeningen aan te passen.
import { html, useContext, useState } from './vendor/preact-htm.js';
import * as L from './logic.js';
import { App } from './context.js';
import { BAD, CAT_ICONS, CatIcon, Field, Icon, Money, Row, Segments, Sheet, Switch, badAmount, dayName, eur, guessIcon, monthName } from './parts.js';

// De versie van deze maand, of anders de eerstvolgende die nog komt.
const later = (item, month) => item.versions.filter((v) => v.from > month).sort((a, b) => (a.from < b.from ? -1 : 1))[0] || null;
const last = (item, month) => L.versionAt(item, month) || later(item, month);
const active = (S, type, month) => S.plan.filter((x) => x.type === type && last(x, month));

export function PlanView() {
  const { S, today, open, act } = useContext(App);
  const month = L.monthOf(today), plan = L.monthPlan(S, month);
  const value = (x) => eur(L.planAmount(S, x, month));
  const sub = (x) => {
    const v = L.versionAt(x, month), name = monthName(month);
    const next = later(x, month);
    if (!v) return `${next.to === next.from ? 'Enkel in' : 'Vanaf'} ${monthName(next.from)}, ${eur(next.cents)}`;
    if (next && next.cents !== v.cents) return `Vanaf ${monthName(next.from)}: ${eur(next.cents)}`;
    if (x.ex && month in x.ex) return x.ex[month] == null ? `Overgeslagen in ${name}` : `Ander bedrag in ${name}`;
    if (L.estAt(x, month)) return x.closed && x.closed[month] ? `Echt bedrag van ${name}` : `Schatting van ${eur(v.cents)}`;
    return v.to === month && v.from === month ? `Enkel in ${name}, dag ${v.day}` : `Dag ${v.day}`;
  };
  const group = (type, title, add) => html`<div class="kop"><h3>${title}</h3>${add && html`<button class="link" onClick=${() => open('plan', { type })}>Toevoegen</button>`}</div>
    ${active(S, type, month).length ? html`<div class="lijst">${active(S, type, month).map((x) => html`<${Row} key=${x.id} title=${x.name} sub=${sub(x)} value=${value(x)} onClick=${() => open('plan', { id: x.id })} />`)}</div>`
      : html`<div class="leeg">Nog niets ingevuld</div>`}`;
  const goals = S.goals.filter((g) => !g.archived), accounts = S.accounts.filter((a) => !a.archived), cats = S.cats.filter((c) => !c.archived);
  const yearly = (S.yearly || []).map((y) => ({ y, s: L.yearlyAt(S, y, month) })).filter((x) => !x.s.ended);
  const hasDeposit = active(S, 'deposit', month).length > 0;
  const backupDays = L.daysBetween(S.lastBackup || S.since, today);
  const totals = L.loanTotals(S);
  return html`<header class="top"><h1>Plan</h1>
      <div class="num groot-num">${eur(plan.free)}</div><small>vrij in ${monthName(month)}${plan.estimated ? ', met geschat loon' : ''}</small></header>
    <main class="panel">
      ${group('income', 'Inkomen', true)}
      ${group('cost', 'Vaste kosten', true)}
      ${group('deposit', 'Storting', !hasDeposit)}
      <div class="kop"><h3>Jaarkosten</h3><button class="link" onClick=${() => open('yearly', {})}>Toevoegen</button></div>
      ${yearly.length ? html`<div class="lijst">${yearly.map(({ y, s }) => html`<button key=${y.id} class="row" onClick=${() => open('yearly', { id: y.id })}><span class="row-main"><b>${y.name}</b><small>${s.started ? `${eur(s.pot)} van ${eur(s.cents)}` : `${eur(s.cents)}, start in ${monthName(s.from)}`}, tegen ${dayName(s.due, { day: 'numeric', month: 'long', ...(s.due.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })}</small><span class="voort" style="display:block"><i style=${`width:${Math.max(0, Math.min(100, s.pot / s.cents * 100))}%`}></i></span></span></button>`)}</div>` : html`<div class="leeg">Verzekering, belastingen, cadeaus: zet elke maand een stukje opzij</div>`}
      <div class="kop"><h3>Sparen</h3><button class="link" onClick=${() => open('goal', {})}>Toevoegen</button></div>
      ${goals.length ? html`<div class="lijst">${goals.map((g) => { const saved = L.goalSaved(S, g.id); return html`<button key=${g.id} class="row" onClick=${() => open('goal', { id: g.id })}><span class="row-main"><b>${g.name}</b><small>${eur(saved)}${g.target > 0 ? ` van ${eur(g.target)}` : ' gespaard'}${g.by && saved < g.target ? `, tegen ${monthName(g.by, true)}` : ''}</small>${g.target > 0 && html`<span class="voort" style="display:block"><i style=${`width:${Math.min(100, saved / g.target * 100)}%`}></i></span>`}</span></button>`; })}</div>` : html`<div class="leeg">Nog geen spaardoel</div>`}
      <div class="kop"><h3>Categorieën</h3><button class="link" onClick=${() => open('catEdit', {})}>Toevoegen</button></div>
      <div class="lijst">${cats.map((c) => { const limit = L.limitAt(c, month); return html`<${Row} key=${c.id} title=${c.name} icon=${html`<${CatIcon} cat=${c} size=${20} />`} color=${c.color} sub=${limit == null ? null : `Limiet ${eur(limit)} per maand`} onClick=${() => open('catEdit', { id: c.id })} />`; })}</div>
      <div class="kop"><h3>Rekeningen</h3><button class="link" onClick=${() => open('account', {})}>Toevoegen</button></div>
      <div class="lijst">${accounts.map((a) => html`<${Row} key=${a.id} title=${a.name} sub=${a.checks.length ? `Gelijkgezet op ${dayName(a.checks[a.checks.length - 1].date, { day: 'numeric', month: 'long' })}` : 'Saldo nog niet ingevuld, telt vanaf € 0'} value=${eur(L.balance(S, a.id, today))} onClick=${() => open('account', { id: a.id })} />`)}
        <div class="row totaal"><span class="row-main"><b>Vermogen</b>${(totals.get > 0 || totals.owe > 0) && html`<small>Met wat je nog krijgt of terugbetaalt</small>`}</span><span class="row-val">${eur(L.netWorth(S, today))}</span></div></div>
      ${accounts.length > 1 && html`<button class="link" onClick=${() => open('move', {})}>Geld verplaatsen</button>`}
      <div class="kop"><h3>App</h3></div>
      <div class="lijst"><${Row} title="Back-up" sub=${backupDays < 1 ? 'Laatste: vandaag' : `Laatste: ${backupDays} ${backupDays === 1 ? 'dag' : 'dagen'} geleden`} onClick=${() => open('backup', {})} /></div>
      <div style="margin-top:12px"><${Segments} label="Weergave" options=${[['light', 'Licht'], ['dark', 'Donker'], ['auto', 'Volgt iPhone']]} value=${S.theme} onChange=${(t) => act((s) => { s.theme = t; })} /></div>
    </main>`;
}

const TITLES = { income: 'Inkomen', cost: 'Vaste kost', deposit: 'Gemeenschappelijke rekening' };
export function PlanSheet({ id, type: newType }) {
  const { S, today, act, close } = useContext(App);
  const month = L.monthOf(today), next = L.shiftMonth(month, 1);
  const item = S.plan.find((x) => x.id === id) || (newType === 'deposit' ? S.plan.find((x) => x.type === 'deposit') : undefined), type = item ? item.type : newType;
  const v = item ? last(item, month) : null, now = item && L.versionAt(item, month), startsNext = !!v && !now;
  const [name, setName] = useState(item ? item.name : type === 'deposit' ? TITLES.deposit : '');
  const [cents, setCents] = useState(v ? v.cents : null);
  const [day, setDay] = useState(String(v ? v.day : 1));
  const [acc, setAcc] = useState((v && v.acc) || S.defaultAcc);
  const [est, setEst] = useState(v ? L.estAt(item, v.from) : type === 'deposit');
  const [from, setFrom] = useState(startsNext ? v.from : month);
  const [once, setOnce] = useState(!!(v && v.to && v.to === v.from));
  const ex = item && item.ex && month in item.ex ? item.ex[month] : undefined;
  const [skip, setSkip] = useState(ex === null);
  const [other, setOther] = useState(ex == null ? null : ex);
  const [err, setErr] = useState('');
  const closed = item && item.closed && item.closed[month];

  // Een andere maand kiezen toont wat daar al gepland staat.
  const pickFrom = (m) => {
    const w = item && L.versionAt(item, m);
    setFrom(m); setErr('');
    if (w) { setCents(w.cents); setDay(String(w.day)); setAcc(w.acc || S.defaultAcc); setEst(L.estAt(item, m)); setOnce(w.to === w.from); }
  };
  const save = () => {
    if (badAmount()) return setErr(BAD);
    const d = Number(day);
    if (!name.trim()) return setErr('Geef een naam.');
    if (!cents) return setErr('Vul een bedrag in.');
    if (!(d >= 1 && d <= 31)) return setErr('Kies een dag van 1 tot 31.');
    const w = item && L.versionAt(item, from);
    const changed = !w || w.cents !== cents || w.day !== d || w.acc !== acc || L.estAt(item, from) !== est || once !== (w.to === w.from);
    const ok = act((s) => {
      let p = item && s.plan.find((x) => x.id === item.id);
      if (!p) { p = { id: L.uid(), type, name: '', versions: [] }; s.plan.push(p); }
      p.name = name.trim();
      if (changed) {
        if (v && v.to === v.from) p.versions = p.versions.filter((x) => x.from !== v.from);
        if (startsNext || once) p.versions = p.versions.filter((x) => x.from < from);
        L.setVersion(p, from, { cents, day: d, acc, est, ...(once ? { to: from } : w && w.to === w.from ? { to: undefined } : {}) });
      }
      p.ex = { ...p.ex };
      if (from !== month) return;
      if (skip) p.ex[month] = null; else if (other != null) p.ex[month] = other; else delete p.ex[month];
    }, 'Bewaard');
    if (ok) close();
  };
  const stop = () => { if (act((s) => { const p = s.plan.find((x) => x.id === item.id); L.endPlan(p, from); if (from === month && p.ex) delete p.ex[month]; }, 'Gestopt')) close(); };
  return html`<${Sheet} title=${TITLES[type]} onClose=${close}>
    ${type !== 'deposit' && html`<${Field} label="Naam"><input value=${name} maxlength="40" autocomplete="off" onInput=${(e) => setName(e.target.value)} /><//>`}
    <${Money} key=${'b' + from} label=${once ? 'Bedrag' : est ? 'Schatting per maand' : 'Bedrag per maand'} value=${cents} onChange=${setCents} hint=${type === 'deposit' ? 'Dit bedrag is gereserveerd. Elke storting gaat ervan af.' : type === 'income' && est ? 'Neem liever iets te laag dan te hoog.' : null} />
    ${type === 'income' && html`<${Switch} label="Wisselt per maand" hint="Je noteert zelf wat er binnenkomt." on=${est} onChange=${setEst} />`}
    <div class="twee">${type !== 'deposit' && html`<${Field} label=${type === 'income' ? 'Komt binnen op dag' : 'Gaat af op dag'}><input inputmode="numeric" value=${day} onInput=${(e) => setDay(e.target.value.replace(/\D/g, '').slice(0, 2))} /><//>`}
      ${!est && html`<${Field} label="Rekening"><select value=${acc} onChange=${(e) => setAcc(e.target.value)}>${S.accounts.filter((a) => !a.archived || a.id === acc).map((a) => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select><//>`}</div>
    <${Field} label=${once ? 'In' : 'Geldt vanaf'}><select value=${from} onChange=${(e) => pickFrom(e.target.value)}>${[...new Set([month, next, from])].map((m) => html`<option key=${m} value=${m}>${monthName(m, true)}</option>`)}</select><//>
    ${type === 'cost' && html`<${Switch} label="Eenmalig" hint="Voor een kost die je ziet aankomen." on=${once} onChange=${setOnce} />`}
    ${now && from === month && !once && html`<div class="blok"><b>Enkel in ${monthName(month)}</b>
      <${Switch} label="Overslaan" on=${skip} onChange=${setSkip} />
      ${!skip && html`<${Money} label="Ander bedrag" value=${other} onChange=${setOther} hint="Leeg = het gewone bedrag" />`}</div>`}
    ${closed && html`<button class="knop stil" onClick=${() => act((s) => { s.plan.find((x) => x.id === item.id).closed[month] = false; }, 'Schatting telt weer mee')}>Er komt nog iets in ${monthName(month)}</button>`}
    <div class="fout" role="alert">${err}</div>
    <button class="knop" onClick=${save}>Bewaar</button>
    ${v && html`<button class="knop kaal" onClick=${stop}>Stoppen vanaf ${monthName(from)}</button>`}
  <//>`;
}

// Een grote kost die je elke maand een stukje opzijzet.
export function YearlySheet({ id }) {
  const { S, today, act, open, close } = useContext(App);
  const month = L.monthOf(today), next = L.shiftMonth(month, 1), item = (S.yearly || []).find((y) => y.id === id);
  const now = item && L.yearlyAt(S, item, month);
  // Al betaald deze maand: een aanpassing geldt dan voor de volgende keer.
  const planned = item && item.versions.find((v) => v.from > month), shown = planned || now;
  const [name, setName] = useState(item ? item.name : '');
  const [cents, setCents] = useState(shown ? shown.cents : null);
  const [due, setDue] = useState(shown ? shown.due : '');
  const [repeat, setRepeat] = useState(shown ? !!shown.repeat : true);
  const [start, setStart] = useState(item ? null : L.dayOf(today) > 15 ? next : month);
  const [err, setErr] = useState('');
  const from = !item ? start : planned ? planned.from : now.closed ? next : month;
  const valid = cents && L.isDate(due) && L.monthOf(due) >= from;
  const preview = () => {
    const y = { id: item ? item.id : 'nieuw', closed: item && item.closed, versions: (item ? item.versions.filter((v) => v.from !== from) : []).concat([{ from, cents, due, repeat }]) };
    return L.yearlyAt(S, y, from).charge;
  };
  const save = () => {
    if (badAmount()) return setErr(BAD);
    if (!name.trim()) return setErr('Geef een naam.');
    if (!cents) return setErr('Vul een bedrag in.');
    if (!L.isDate(due)) return setErr('Kies wanneer je het moet betalen.');
    const changed = !shown || shown.cents !== cents || shown.due !== due || !!shown.repeat !== repeat;
    if ((!shown || shown.due !== due) && (due < today || L.monthOf(due) < from)) return setErr('Kies een datum die nog komt, na de start.');
    const ok = act((s) => {
      if (!s.yearly) s.yearly = [];
      let y = s.yearly.find((x) => x.id === id);
      if (!y) { y = { id: L.uid(), versions: [] }; s.yearly.push(y); }
      y.name = name.trim();
      if (changed) y.versions = y.versions.filter((v) => v.from !== from).concat([{ from, cents, due, repeat }]);
    }, 'Bewaard');
    if (ok) close();
  };
  const stop = () => { if (act((s) => { L.stopYearly(s, s.yearly.find((x) => x.id === id), month); }, 'Gestopt')) close(); };
  const line = (a, b, cls = '') => html`<div class=${'som ' + cls}><span>${a}</span><b>${b}</b></div>`;
  const paidNow = item ? S.tx.filter((t) => t.yearId === id && L.monthOf(t.date) === month).reduce((s, t) => s + t.cents, 0) : 0;
  return html`<${Sheet} title=${item ? item.name : 'Jaarkost'} onClose=${close}>
    ${item && now.started && html`<div class="blok">
      ${line('Stond al opzij', eur(now.pot + paidNow - now.charge))}${line(now.charge < 0 ? `Komt vrij in ${monthName(month)}` : `Erbij in ${monthName(month)}`, eur(now.charge))}${paidNow > 0 && line('Betaald', eur(-paidNow))}
      <div class="som lijn"><span>Staat opzij</span><b class="pil">${eur(now.pot)}</b></div>
      ${!now.closed && html`<div class="voort"><i style=${`width:${Math.min(100, now.pot / now.cents * 100)}%`}></i></div>`}
      <button class="knop" style="margin-top:14px" onClick=${() => open('add', { yearId: id })}>Betaling noteren</button></div>`}
    <${Field} label="Naam"><input value=${name} maxlength="40" autocomplete="off" placeholder="Bv. autoverzekering, kerstcadeaus" onInput=${(e) => setName(e.target.value)} /><//>
    <${Money} label="Bedrag in totaal" value=${cents} onChange=${setCents} />
    <${Field} label="Te betalen op"><input type="date" value=${due} min=${today} onInput=${(e) => { setDue(e.target.value); setErr(''); }} /><//>
    ${!item && html`<${Field} label="Begin met opzijzetten in"><select value=${start} onChange=${(e) => setStart(e.target.value)}>${[month, next].map((m) => html`<option key=${m} value=${m}>${monthName(m, true)}</option>`)}</select><//>`}
    <${Switch} label="Komt elk jaar terug" on=${repeat} onChange=${setRepeat} />
    ${valid ? html`<p class="uitleg">Dat is ${eur(Math.max(0, preview()))} in ${monthName(from)}. Het geld blijft op je rekening staan, maar telt niet meer mee als vrij.</p>` : html`<p class="uitleg">De app zet elke maand een deel opzij, zodat je weekbedrag niet plots zakt.</p>`}
    <div class="fout" role="alert">${err}</div><button class=${'knop' + (item && now.started ? ' stil' : '')} onClick=${save}>Bewaar</button>
    ${item && html`<button class="knop kaal" onClick=${stop}>Stoppen${now.pot > 0 ? `, ${eur(now.pot)} komt vrij` : ''}</button>`}
  <//>`;
}

export function GoalSheet({ id }) {
  const { S, today, act, open, close } = useContext(App);
  const month = L.monthOf(today), goal = S.goals.find((g) => g.id === id);
  const plan = goal && S.plan.find((x) => x.type === 'saving' && x.goalId === id), v = plan && L.versionAt(plan, month);
  const [name, setName] = useState(goal ? goal.name : '');
  const [target, setTarget] = useState(goal && goal.target ? goal.target : null);
  const [monthly, setMonthly] = useState(v ? v.cents : null);
  const [by, setBy] = useState((goal && goal.by) || '');
  // Met een einddatum rekent de app het maandbedrag uit.
  const need = target && by >= month ? L.goalNeed(S, id, target, by, month) : null, amount = by ? need : monthly;
  const [acc, setAcc] = useState(goal ? goal.acc : S.defaultAcc);
  const [err, setErr] = useState('');
  const save = () => {
    if (badAmount()) return setErr(BAD);
    if (!name.trim()) return setErr('Geef een naam.');
    if (by && !target) return setErr('Vul ook een doelbedrag in.');
    if (by && by < month) return setErr('Kies een maand die nog komt, of maak de einddatum leeg.');
    const to = by || undefined;
    const ok = act((s) => {
      let g = s.goals.find((x) => x.id === id);
      if (!g) { g = { id: L.uid() }; s.goals.push(g); }
      Object.assign(g, { name: name.trim(), target: target || 0, acc });
      if (by) g.by = by; else delete g.by;
      let p = s.plan.find((x) => x.type === 'saving' && x.goalId === g.id);
      if (amount) {
        if (!p) { p = { id: L.uid(), type: 'saving', goalId: g.id, name: '', versions: [] }; s.plan.push(p); }
        p.name = g.name;
        if (!v || v.cents !== amount || v.to !== to) L.setVersion(p, month, { cents: amount, day: 1, to });
      } else if (p && v) L.endPlan(p, month);
    }, 'Bewaard');
    if (ok) close();
  };
  const archive = () => { if (act((s) => { s.goals.find((x) => x.id === id).archived = true; const p = s.plan.find((x) => x.type === 'saving' && x.goalId === id); if (p) L.endPlan(p, month); }, 'Spaardoel verwijderd')) close(); };
  return html`<${Sheet} title=${goal ? goal.name : 'Spaardoel'} onClose=${close}>
    ${goal && html`<div class="blok"><div class="num groot-num" style="margin-top:0">${eur(L.goalSaved(S, id))}</div><small>${goal.target ? `gespaard van ${eur(goal.target)}` : 'gespaard'}</small>
      <button class="knop" style="margin-top:14px" onClick=${() => open('add', { kind: 'save', goalId: id })}>Sparen</button></div>`}
    <${Field} label="Naam"><input value=${name} maxlength="40" autocomplete="off" onInput=${(e) => setName(e.target.value)} /><//>
    <${Money} label="Doelbedrag, niet verplicht" value=${target} onChange=${setTarget} />
    <${Field} label="Klaar tegen, niet verplicht"><input type="month" value=${by} min=${month} onInput=${(e) => { setBy(e.target.value); setErr(''); }} /><//>
    ${by ? html`<div class="blok"><div class="som"><span>Per maand opzij</span><b class="pil">${need == null ? '?' : eur(need)}</b></div><small>${need == null ? 'Vul een doelbedrag in en kies een maand die nog komt.' : 'Zo haal je het op tijd. Dit gaat vanaf dag 1 van je vrije bedrag af.'}</small></div>`
      : html`<${Money} label="Per maand opzij, niet verplicht" value=${monthly} onChange=${setMonthly} hint="Dit gaat vanaf dag 1 van je vrije bedrag af." />`}
    <${Field} label="Staat op rekening"><select value=${acc} onChange=${(e) => setAcc(e.target.value)}>${S.accounts.filter((a) => !a.archived || a.id === acc).map((a) => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select><//>
    <div class="fout" role="alert">${err}</div><button class=${'knop' + (goal ? ' stil' : '')} onClick=${save}>Bewaar</button>
    ${goal && html`<button class="knop kaal" onClick=${archive}>Spaardoel verwijderen</button>`}
  <//>`;
}

export function CatEditSheet({ id, onDone }) {
  const { S, today, act, close } = useContext(App);
  const month = L.monthOf(today), cat = S.cats.find((c) => c.id === id);
  const [name, setName] = useState(cat ? cat.name : '');
  const [color, setColor] = useState(cat ? cat.color : L.COLORS[S.cats.length % L.COLORS.length]);
  const [icon, setIcon] = useState(cat ? (cat.emoji ? 'emoji' : cat.icon) : null);
  const [limit, setLimit] = useState(cat ? L.limitAt(cat, month) : null);
  const [err, setErr] = useState('');
  const full = L.limitCount(S, month, id) >= L.MAX_LIMITS, shown = icon || guessIcon(name);
  const save = () => {
    if (badAmount()) return setErr(BAD);
    if (!name.trim()) return setErr('Geef een naam.');
    let made = id;
    const ok = act((s) => {
      let c = s.cats.find((x) => x.id === id);
      if (!c) { c = { id: L.uid(), limits: [] }; s.cats.push(c); made = c.id; }
      Object.assign(c, { name: name.trim(), color });
      if (icon !== 'emoji') { c.icon = shown; delete c.emoji; }
      const l = limit || null;
      if (l !== L.limitAt(c, month)) L.setLimit(c, month, l);
    }, 'Bewaard');
    if (ok) { close(); if (onDone) onDone(made); }
  };
  return html`<${Sheet} title=${cat ? 'Categorie' : 'Nieuwe categorie'} onClose=${close}>
    <${Field} label="Naam"><input value=${name} maxlength="30" autocomplete="off" onInput=${(e) => setName(e.target.value)} /><//>
    <div class="label">Kleur</div><div class="kleuren" role="group" aria-label="Kleur">${L.COLORS.map((c) => html`<button key=${c} class=${'c-' + c} aria-label=${c} aria-pressed=${c === color} onClick=${() => setColor(c)}></button>`)}</div>
    <div class="label">Icoon</div><div class=${'kleuren icoontjes c-' + color} role="group" aria-label="Icoon">${cat && cat.emoji && html`<button aria-label="Huidige emoji" aria-pressed=${icon === 'emoji'} onClick=${() => setIcon('emoji')}><span class="emoji">${cat.emoji}</span></button>`}${CAT_ICONS.map((i) => html`<button key=${i} aria-label=${i} aria-pressed=${i === shown} onClick=${() => setIcon(i)}><${Icon} name=${i} /></button>`)}</div>
    ${full && limit == null ? html`<p class="uitleg" style="margin-bottom:12px">Je hebt al ${L.MAX_LIMITS} limieten. Haal er eerst een weg om hier een limiet te zetten.</p>`
      : html`<${Money} label="Limiet per maand, niet verplicht" value=${limit} onChange=${setLimit} hint="Leeg = geen limiet. Je weekbedrag blijft de grens." />`}
    <div class="fout" role="alert">${err}</div><button class="knop" onClick=${save}>Bewaar</button>
    ${cat && html`<button class="knop kaal" onClick=${() => { if (act((s) => { s.cats.find((x) => x.id === id).archived = true; }, 'Categorie verwijderd')) close(); }}>Verwijderen uit de lijst</button>`}
  <//>`;
}

export function AccountSheet({ id }) {
  const { S, today, act, close } = useContext(App);
  const a = S.accounts.find((x) => x.id === id), current = a && a.checks.length ? L.balance(S, id, today) : null;
  const [name, setName] = useState(a ? a.name : '');
  const [cents, setCents] = useState(current);
  const [std, setStd] = useState(a ? S.defaultAcc === id : false);
  const [err, setErr] = useState('');
  const inUse = a && (S.defaultAcc === id || S.goals.some((g) => !g.archived && g.acc === id) || S.plan.some((p) => { const v = last(p, L.monthOf(today)); return v && v.acc === id && p.type !== 'saving'; }));
  const save = () => {
    if (badAmount()) return setErr(BAD);
    if (!name.trim()) return setErr('Geef een naam.');
    const ok = act((s) => {
      let x = s.accounts.find((y) => y.id === id);
      if (!x) { x = { id: L.uid(), checks: [] }; s.accounts.push(x); }
      x.name = name.trim();
      if (cents != null && cents !== current) x.checks.push({ at: new Date().toISOString(), date: today, cents });
      if (std) s.defaultAcc = x.id;
    }, 'Bewaard');
    if (ok) close();
  };
  return html`<${Sheet} title=${a ? a.name : 'Nieuwe rekening'} onClose=${close}>
    <${Field} label="Naam"><input value=${name} maxlength="30" autocomplete="off" onInput=${(e) => setName(e.target.value)} /><//>
    <${Money} label="Saldo volgens je bank" value=${cents} allowNeg=${true} onChange=${setCents} hint="Pas dit aan als het niet meer klopt. Je uitgaven veranderen niet." />
    ${!(a && S.defaultAcc === id) && html`<${Switch} label="Standaardrekening" hint="Nieuwe uitgaven gaan hiervan af." on=${std} onChange=${setStd} />`}
    <div class="fout" role="alert">${err}</div><button class="knop" onClick=${save}>Bewaar</button>
    ${a && (inUse ? html`<p class="uitleg">Deze rekening is in gebruik als standaard, bij een spaardoel of in je plan. Verander dat eerst om ze te verwijderen.</p>`
      : html`<button class="knop kaal" onClick=${() => { if (act((s) => { s.accounts.find((x) => x.id === id).archived = true; }, 'Rekening verwijderd')) close(); }}>Rekening verwijderen</button>`)}
  <//>`;
}

export function MoveSheet({ tx }) {
  const { S, today, act, close } = useContext(App);
  const list = S.accounts.filter((a) => !a.archived || (tx && (a.id === tx.acc || a.id === tx.toAcc)));
  const [from, setFrom] = useState(tx ? tx.acc : S.defaultAcc);
  const [to, setTo] = useState(tx ? tx.toAcc : (list.find((a) => a.id !== S.defaultAcc) || {}).id);
  const [cents, setCents] = useState(tx ? tx.cents : null);
  const [err, setErr] = useState('');
  const save = () => {
    if (!cents) return setErr('Vul een bedrag in.');
    if (from === to) return setErr('Kies twee verschillende rekeningen.');
    const t = { date: today, created: new Date().toISOString(), ...tx, id: tx ? tx.id : L.uid(), kind: 'move', cents, acc: from, toAcc: to };
    if (act((s) => { s.tx = s.tx.filter((x) => x.id !== t.id).concat([t]); }, tx ? 'Aangepast' : 'Verplaatst')) close();
  };
  const pick = (value, set) => html`<select value=${value} onChange=${(e) => set(e.target.value)}>${list.map((a) => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select>`;
  return html`<${Sheet} title="Geld verplaatsen" onClose=${close}>
    <p class="uitleg" style="margin:0 4px 14px">Dit is geen uitgave en verandert je weekbedrag niet. Cash afhalen doe je ook zo, naar een rekening Cash.</p>
    <div class="twee"><${Field} label="Van">${pick(from, setFrom)}<//><${Field} label="Naar">${pick(to, setTo)}<//></div>
    <${Money} label="Bedrag" value=${cents} onChange=${setCents} />
    <div class="fout" role="alert">${err}</div><button class="knop" onClick=${save}>${tx ? 'Bewaar' : 'Verplaats'}</button>
    ${tx && html`<button class="knop kaal" onClick=${() => { if (act((s) => { s.tx = s.tx.filter((x) => x.id !== tx.id); }, 'Verwijderd')) close(); }}>Verwijderen</button>`}
  <//>`;
}

// Tab: wie jou nog iets schuldig is en omgekeerd.
export function LoanView() {
  const { S, open } = useContext(App);
  const all = (S.loans || []).map((l) => ({ l, open: L.loanOpen(S, l) })), t = L.loanTotals(S);
  const get = all.filter((x) => x.open > 0 && x.l.dir === 'lent'), owe = all.filter((x) => x.open > 0 && x.l.dir === 'borrowed'), done = all.filter((x) => x.open <= 0);
  const since = (id) => S.tx.reduce((d, t) => (t.kind === 'loan' && t.loanId === id && (!d || t.date < d) ? t.date : d), '');
  const badge = (l) => html`<${Icon} name=${l.dir === 'lent' ? 'uit' : 'in'} size=${20} />`, kleur = (l) => (l.dir === 'lent' ? 'groen' : 'oker');
  const list = (items, sign) => html`<div class="lijst">${items.map((x) => html`<${Row} key=${x.l.id} title=${x.l.name} icon=${badge(x.l)} color=${kleur(x.l)} sub=${since(x.l.id) ? `Sinds ${dayName(since(x.l.id), { day: 'numeric', month: 'long' })}` : null} value=${sign + eur(x.open)} onClick=${() => open('loan', { id: x.l.id })} />`)}</div>`;
  return html`<header class="top"><h1>Geleend</h1>
      <div class="twee leen-top"><div><div class="num groot-num">${eur(t.get)}</div><small>krijg je nog terug</small></div><div><div class="num groot-num">${eur(t.owe)}</div><small>betaal je nog terug</small></div></div></header>
    <main class="panel">
      <button class="knop" onClick=${() => open('loan', {})}>Geleend of uitgeleend noteren</button>
      ${!get.length && !owe.length && html`<div class="leeg" style="margin-top:14px">Niemand is je iets schuldig, en jij niemand.</div>`}
      ${get.length > 0 && html`<div class="kop"><h3>Krijg je nog terug</h3></div>${list(get, '+ ')}`}
      ${owe.length > 0 && html`<div class="kop"><h3>Betaal je nog terug</h3></div>${list(owe, '− ')}`}
      ${done.length > 0 && html`<div class="kop"><h3>Afgerond</h3></div><div class="lijst">${done.map((x) => html`<${Row} key=${x.l.id} title=${x.l.name} icon=${badge(x.l)} sub=${x.l.dir === 'lent' ? 'Uitgeleend, terugbetaald' : 'Geleend, terugbetaald'} muted=${true} onClick=${() => open('loan', { id: x.l.id })} />`)}</div>`}
      <p class="uitleg">Lenen telt niet als uitgave en verandert je weekbedrag niet. Je saldo en vermogen rekenen het wel mee.</p>
    </main>`;
}

// Geleend of uitgeleend: openstaand bedrag, terugbetalingen en de geschiedenis.
export function LoanSheet({ id }) {
  const { S, today, act, close } = useContext(App);
  const loan = (S.loans || []).find((l) => l.id === id);
  const [dir, setDir] = useState(loan ? loan.dir : 'lent');
  const [name, setName] = useState(loan ? loan.name : '');
  const [cents, setCents] = useState(null);
  const [date, setDate] = useState(today);
  const [acc, setAcc] = useState(S.defaultAcc);
  const [viaAcc, setViaAcc] = useState(true);
  const [err, setErr] = useState(''), [pick, setPick] = useState(null);
  const open = loan ? L.loanOpen(S, loan) : 0, lent = (loan ? loan.dir : dir) === 'lent';
  const moves = loan ? S.tx.filter((t) => t.kind === 'loan' && t.loanId === id).sort((a, b) => (a.date < b.date ? 1 : -1)) : [];
  const save = () => {
    if (badAmount()) return setErr(BAD);
    if (!name.trim()) return setErr('Geef een naam, bv. wie het is.');
    if (!loan && !cents) return setErr('Vul een bedrag in.');
    if (!L.isDate(date) || date > today) return setErr('Kies een datum tot vandaag.');
    const ok = act((s) => {
      if (!s.loans) s.loans = [];
      let l = s.loans.find((x) => x.id === id), flow;
      if (!l) { l = { id: L.uid(), dir }; s.loans.push(l); flow = dir === 'lent' ? 'out' : 'in'; } else flow = l.dir === 'lent' ? 'in' : 'out';
      l.name = name.trim();
      if (cents) s.tx.push({ id: L.uid(), kind: 'loan', loanId: l.id, flow, cents, date, acc, created: new Date().toISOString(), ...(viaAcc ? {} : { noBal: true }) });
    }, loan ? (cents ? 'Terugbetaling bewaard' : 'Bewaard') : 'Bewaard');
    if (ok) close();
  };
  // Eén beweging weg. Is er daarna niets meer, dan verdwijnt de lening mee.
  const removeOne = (txId) => {
    const last = moves.length === 1;
    if (act((s) => { s.tx = s.tx.filter((t) => t.id !== txId); if (last) s.loans = s.loans.filter((l) => l.id !== id); }, last ? 'Lening verwijderd' : 'Verwijderd')) { setPick(null); if (last) close(); }
  };
  const remove = () => { if (act((s) => { s.loans = s.loans.filter((l) => l.id !== id); s.tx = s.tx.filter((t) => !(t.kind === 'loan' && t.loanId === id)); }, 'Verwijderd')) close(); };
  const who = html`<${Field} label=${lent ? 'Aan wie' : 'Van wie'}><input value=${name} maxlength="40" autocomplete="off" placeholder=${lent ? 'Bv. Sam, etentje' : 'Bv. mama'} onInput=${(e) => setName(e.target.value)} /><//>`;
  return html`<${Sheet} title=${loan ? loan.name : 'Geleend of uitgeleend'} onClose=${close}>
    ${loan ? html`<div class="blok"><div class="num groot-num" style="margin-top:0">${eur(Math.max(0, open))}</div><small>${open <= 0 ? 'Helemaal terugbetaald' : lent ? `krijg je nog terug van ${loan.name}` : `betaal je nog terug aan ${loan.name}`}${open < 0 ? `, ${eur(-open)} te veel` : ''}</small></div>`
      : html`<${Segments} label="Richting" value=${dir} onChange=${setDir} options=${[['lent', 'Ik leende uit'], ['borrowed', 'Ik leende']]} />`}
    ${!loan && who}
    ${(!loan || open > 0) && html`<${Money} label=${loan ? 'Terugbetaald, niet verplicht' : 'Bedrag'} value=${cents} onChange=${setCents} hint=${loan ? `Nog open: ${eur(open)}` : 'Telt niet als uitgave en verandert je weekbedrag niet.'} />`}
    <div class="twee"><${Field} label="Datum"><input type="date" value=${date} max=${today} onInput=${(e) => setDate(e.target.value)} /><//>
      <${Field} label="Rekening"><select value=${acc} onChange=${(e) => setAcc(e.target.value)}>${S.accounts.filter((a) => !a.archived).map((a) => html`<option key=${a.id} value=${a.id}>${a.name}</option>`)}</select><//></div>
    <${Switch} label="Ging via mijn rekening" hint="Uit als het cash was of iemand anders betaalde." on=${viaAcc} onChange=${setViaAcc} />
    ${loan && who}
    <div class="fout" role="alert">${err}</div><button class="knop" onClick=${save}>${loan && cents ? 'Terugbetaling bewaren' : 'Bewaar'}</button>
    ${moves.length > 0 && html`<div class="kop"><h3>Geschiedenis</h3><small>Tik om te verwijderen</small></div><div class="lijst">${moves.map((t) => html`<${Row} key=${t.id} title=${L.loanLabel(loan, t)} sub=${dayName(t.date, { day: 'numeric', month: 'long', year: 'numeric' })} value=${(t.flow === 'in' ? '+ ' : '− ') + eur(t.cents)} onClick=${() => setPick(pick === t.id ? null : t.id)} />${pick === t.id && html`<button key=${'x' + t.id} class="knop kaal" onClick=${() => removeOne(t.id)}>${moves.length === 1 ? 'Verwijderen, met de hele lening' : 'Deze regel verwijderen'}</button>`}`)}</div>`}
    ${loan && html`<button class="knop kaal" onClick=${remove}>Hele lening verwijderen</button>`}
  <//>`;
}
