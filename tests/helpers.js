// Gedeelde bouwstenen voor de tests. Bedragen in centen, vandaag is dinsdag 22 december 2026.
import * as L from '../logic.js';

export const TODAY = '2026-12-22';
export const NOW = '2026-12-22T10:00:00.000Z';
let n = 0;
export const tx = (kind, cents, date, o = {}) => ({ id: 't' + n++, kind, cents, date, created: date + 'T12:00:00.000Z', acc: 'zicht', ...o });
export const plan = (type, cents, o = {}) => ({ id: 'p' + n++, type, name: type, versions: [{ from: '2026-01', cents, day: 1, acc: 'zicht', est: false }], ...o });
export const account = (id, cents, date = '2026-12-01') => ({ id, name: id, checks: cents == null ? [] : [{ at: date + 'T08:00:00.000Z', date, cents }] });
export const state = (o = {}) => ({ ...L.emptyState(TODAY), ready: true, defaultAcc: 'zicht', accounts: [account('zicht', 100000), account('spaar', 0)], ...o });
export const old = (o = {}) => ({
  theme: 'light', incomes: [], fixed: [], envelopes: [{ id: 'e1', emoji: '🛒', name: 'Boodschappen', budget: 300, ci: 0 }], recurring: [], goals: [], rollover: false,
  accounts: [{ id: 'r1', emoji: '🏦', name: 'Zichtrekening', start: 1000 }], startMonth: '2026-07', recDone: TODAY, tx: [], ...o,
});
