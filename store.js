// Bewaren op dit toestel. Overschrijft nooit iets dat niet gelezen kon worden.
import * as L from './logic.js';
import { isOld } from './migrate.js';

const TEST = location.pathname.includes('/test/');
export const KEY = TEST ? 'budget-v2-test' : 'budget-v2';
const PREV = KEY + '-vorige';

let state = null;
let raw = null;
let listeners = [];
export const notices = { load: null, save: false };
export const get = () => state;
export const subscribe = (fn) => { listeners.push(fn); return () => { listeners = listeners.filter((f) => f !== fn); }; };
const emit = () => listeners.forEach((fn) => fn());

export const now = () => new Date();
export const today = () => L.iso(now());

function read(key) {
  const text = localStorage.getItem(key);
  if (text == null) return { text: null };
  try {
    const data = JSON.parse(text);
    return L.problem(data) ? { text, bad: true } : { text, data };
  } catch (e) { return { text, bad: true }; }
}

export function load() {
  let main;
  try { main = read(KEY); } catch (e) { notices.save = true; locked = true; state = L.emptyState(today()); return; }
  if (main.data) {
    state = main.data; raw = main.text;
    try { localStorage.setItem(PREV, main.text); } catch (e) { /* geen plaats voor een extra kopie */ }
    return;
  }
  if (main.bad) {
    // Zet de onleesbare data apart. Lukt dat niet, dan slaan we niets op.
    try { localStorage.setItem(`${KEY}-onleesbaar-${Date.now()}`, main.text); } catch (e) { notices.save = true; locked = true; }
    let prev = {};
    try { prev = read(PREV); } catch (e) { /* geen kopie */ }
    notices.load = prev.data ? 'vorige' : 'leeg';
    state = prev.data || L.emptyState(today());
    if (!locked) { if (prev.data) persist(state); else localStorage.removeItem(KEY); }
    return;
  }
  state = L.emptyState(today());
}

let locked = false;
function persist(next) {
  if (locked) { notices.save = true; return; }
  const text = JSON.stringify(next);
  try { if (raw) localStorage.setItem(PREV, raw); } catch (e) { /* kopie is extra */ }
  try { localStorage.setItem(KEY, text); raw = text; notices.save = false; } catch (e) { notices.save = true; }
}

// fn past een kopie aan. Geeft een functie terug die de wijziging ongedaan maakt.
export function update(fn) {
  const before = state, next = JSON.parse(JSON.stringify(state));
  fn(next);
  const wrong = L.problem(next);
  if (wrong) throw new Error('Niet bewaard: ' + wrong);
  state = next; persist(next); emit();
  // Enkel als er intussen niets anders veranderd is.
  return () => { if (state !== next) return false; state = before; persist(before); emit(); return true; };
}

// Voor een import alles vervangt: houd de huidige gegevens apart, zodat je terug kunt.
const BEFORE = KEY + '-voor-import';
export function replace(next) {
  return (s) => {
    if (state.ready) localStorage.setItem(BEFORE, JSON.stringify(state));
    for (const k of Object.keys(s)) delete s[k]; Object.assign(s, JSON.parse(JSON.stringify(next)));
  };
}
export function beforeImport() { try { return read(BEFORE).data || null; } catch (e) { return null; } }

// Een tweede open venster of een terugkeer naar de app: neem de nieuwste bewaarde versie.
export function refresh() {
  try {
    const main = read(KEY);
    if (main.data && main.text !== raw && !notices.save) { state = main.data; raw = main.text; }
  } catch (e) { /* opslag niet bereikbaar */ }
  emit();
}

export function oldData() {
  try {
    const data = JSON.parse(localStorage.getItem('budget-v1'));
    return isOld(data) ? data : null;
  } catch (e) { return null; }
}

// ---------- back-up ----------
export async function shareBackup() {
  const name = `budget-backup-${today()}.json`;
  const text = JSON.stringify(state, null, 1);
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) {
      if (e.name === 'AbortError') return false;
      throw e;
    }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  update((s) => { s.lastBackup = today(); });
  return true;
}
export async function readBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { throw new Error('Dit bestand is geen back-up van Budget.'); }
  if (isOld(data)) return { old: data };
  const wrong = L.problem(data);
  if (wrong) throw new Error(`Deze back-up kan niet gelezen worden (${wrong}). Je huidige gegevens zijn niet veranderd.`);
  return { data };
}
