// Gedeelde bouwstenen.
import { html, useContext, useEffect, useRef, useState } from './vendor/preact-htm.js';
import * as L from './logic.js';
import { App } from './context.js';

const nf = (d) => new Intl.NumberFormat('nl-BE', { minimumFractionDigits: d, maximumFractionDigits: d });
const whole = nf(0), exact = nf(2);
export const eur = (c, round) => {
  const abs = Math.abs(c), text = round || abs % 100 === 0 ? whole.format(Math.floor(abs / 100)) : exact.format(abs / 100);
  return `${c < 0 ? '−' : ''}€ ${text}`;
};
export const plain = (c) => (c == null ? '' : (c / 100).toFixed(c % 100 ? 2 : 0).replace('.', ','));
const at = (date) => new Date(date + 'T12:00');
export const dayName = (date, o = { weekday: 'long', day: 'numeric', month: 'long' }) => at(date).toLocaleDateString('nl-BE', o);
export const monthName = (m, year) => at(m + '-01').toLocaleDateString('nl-BE', { month: 'long', ...(year ? { year: 'numeric' } : {}) });

// Eenvoudige lijniconen, 24 x 24.
const PATHS = {
  kar: 'M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.2a2 2 0 0 0 2-1.5L20.5 8H6M10 20.5h.01M17 20.5h.01',
  eten: 'M4 12h16a8 8 0 0 1-5 7.4V21H9v-1.6A8 8 0 0 1 4 12ZM9 8c-1.5-1.500 1.500-2.500 0-4M14 8c-1.500-1.500 1.500-2.500 0-4',
  spel: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01',
  trein: 'M8 4h8a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM5 11h14M8.500 14h.01M15.500 14h.01M8 17l-2 3.500M16 17l2 3.500',
  kleding: 'M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0Z',
  zorg: 'M12 20s-8-4.600-8-10.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8 2.500C20 15.400 12 20 12 20Z',
  cadeau: 'M4 9h16v4H4ZM6 13v7h12v-7M12 9v11M12 9S7 9 7 6.500 11 4 12 9c1-5 5-5 5-2.500S12 9 12 9Z',
  huis: 'M4 11 12 4l8 7M6 9.500V20h12V9.500M10 20v-6h4v6',
  boek: 'M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2ZM5 20a2 2 0 0 0 2 1h12v-3',
  koffie: 'M5 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5ZM17 10h1.500a2.500 2.500 0 0 1 0 5H17M9 3v3M13 3v3',
  label: 'M4 5v6.500L12.500 20l7.500-7.500L11.500 4H5a1 1 0 0 0-1 1ZM8.500 8.500h.01',
  plus: 'M12 5v14M5 12h14', terug: 'M15 5l-7 7 7 7', verder: 'M9 5l7 7-7 7', sluit: 'M6 6l12 12M18 6 6 18',
  wis: 'M9 6h11v12H9l-6-6ZM12 9.500l5 5M17 9.500l-5 5', zoek: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14ZM16 16l4.500 4.500',
  in: 'M12 4v13M6 11.500l6 6 6-6M5 21h14', samen: 'M8.500 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20a6 6 0 0 1 12 0M16 4.300a3.500 3.500 0 0 1 0 6.400M18 14.300a6 6 0 0 1 3.500 5.700',
  spaar: 'M12 21V10M12 13c0-4 2.500-7 8-7 0 5-3 7-8 7ZM12 16c0-3-2-5.500-7.500-5.500C4.500 14 7 16 12 16Z', wissel: 'M4 8h15l-4-4M20 16H5l4 4',
  ring: 'M12 3a9 9 0 1 1-9 9M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z', lijst: 'M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01',
  plan: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM9 15a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z', uit: 'M12 20V7M6 12.500l6-6 6 6M5 3h14',
};
// Raadt een icoon uit de naam van een nieuwe categorie.
const GUESS = [['cadeau', /cadeau|kado|kerst|verjaardag|gift/], ['kleding', /kle(ren|ding)|schoen|mode/], ['kar', /boodschap|winkel|supermarkt/], ['koffie', /koffie|caf|drank|drink/], ['eten', /eten|resto|lunch|snack|frituur/], ['trein', /vervoer|trein|bus|auto|benzine|tank|fiets|reis|vakantie/],
  ['zorg', /zorg|dokter|apothe|gezond|sport|kapper|tandarts/], ['huis', /huis|kot|wonen|meubel|tuin/], ['boek', /boek|school|studie|cursus/], ['spel', /spel|game|vrije tijd|hobby|film|concert|uitgaan/]];
export const guessIcon = (name) => (GUESS.find(([, re]) => re.test(name.toLowerCase())) || ['label'])[0];
export const CAT_ICONS = ['kar', 'eten', 'spel', 'trein', 'kleding', 'zorg', 'cadeau', 'huis', 'boek', 'koffie', 'label'];
export const Icon = ({ name, size = 22 }) => html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden="true"><path d=${PATHS[name] || PATHS.label} /></svg>`;
export const CatIcon = ({ cat, size }) => (cat && cat.emoji ? html`<span class="emoji" aria-hidden="true">${cat.emoji}</span>` : html`<${Icon} name=${cat ? cat.icon : 'label'} size=${size} />`);

// Paneel dat van onder komt. Sluit met knop, Escape of tik ernaast.
export function Sheet({ title, onClose, children, back }) {
  const ref = useRef(), { bar } = useContext(App);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    document.documentElement.classList.add('locked');
    return () => { d.close(); if (document.querySelectorAll('dialog[open]').length === 0) document.documentElement.classList.remove('locked'); };
  }, []);
  return html`<dialog ref=${ref} class="sheet" aria-label=${title} onCancel=${(e) => { e.preventDefault(); onClose(); }} onClick=${(e) => { if (e.target === ref.current) onClose(); }}>
    <div class="sheet-in">
      <div class="sheet-top">
        <h2>${title}</h2>
        <button class="round" onClick=${onClose} aria-label=${back ? 'Terug' : 'Sluiten'}><${Icon} name=${back ? 'terug' : 'sluit'} /></button>
      </div>
      ${children}
      ${bar}
    </div>
  </dialog>`;
}

// Staat er in het bovenste paneel een bedrag dat niet klopt?
export const badAmount = () => { const d = [...document.querySelectorAll('dialog[open]')].pop(); return !!(d && d.querySelector('[aria-invalid=true]')); };
export const BAD = 'Een van de bedragen klopt nog niet.';

export const Field = ({ label, hint, children }) => html`<label class="field"><span>${label}</span>${children}${hint && html`<small>${hint}</small>`}</label>`;

// Bedragveld: houdt de tekst zelf bij en geeft centen door (null = leeg of fout).
export function Money({ value, onChange, label, hint, allowNeg }) {
  const [text, setText] = useState(plain(value));
  const c = L.parseAmount(text), wrong = text.trim() !== '' && (c == null || (!allowNeg && c < 0));
  return html`<label class="field"><span>${label}</span>
    <span class="money"><i>€</i><input inputmode=${allowNeg ? 'text' : 'decimal'} autocomplete="off" value=${text} aria-invalid=${wrong ? 'true' : 'false'} placeholder="0"
      onInput=${(e) => { const t = e.target.value; setText(t); const n = L.parseAmount(t); onChange(n == null || (!allowNeg && n < 0) ? null : n, t.trim() === ''); }} /></span>
    ${wrong ? html`<small class="warn">Schrijf een bedrag zoals 1250,50</small>` : hint && html`<small>${hint}</small>`}</label>`;
}

export const Switch = ({ label, hint, on, onChange }) => html`<label class="switch"><span>${label}${hint && html`<small>${hint}</small>`}</span>
  <input type="checkbox" role="switch" checked=${on} onChange=${(e) => onChange(e.target.checked)} /><i></i></label>`;

export const Segments = ({ options, value, onChange, label }) => html`<div class="segments" role="group" aria-label=${label}>
  ${options.map(([v, text]) => html`<button key=${v} aria-pressed=${v === value} onClick=${() => onChange(v)}>${text}</button>`)}</div>`;

export const Row = ({ title, sub, value, onClick, icon, color, muted }) => html`<${onClick ? 'button' : 'div'} class=${'row' + (muted ? ' muted' : '')} onClick=${onClick}>
  ${icon && html`<span class=${'badge c-' + (color || 'steen')}>${icon}</span>`}
  <span class="row-main"><b>${title}</b>${sub && html`<small>${sub}</small>`}</span>
  ${value != null && html`<span class="row-val">${value}</span>`}
</${onClick ? 'button' : 'div'}>`;
