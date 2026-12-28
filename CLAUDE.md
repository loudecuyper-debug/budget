# Budget

Persoonlijke budget-PWA voor de iPhone van de gebruiker (Safari, "Zet op beginscherm"). Kernvraag: hoeveel kan ik deze week nog uitgeven? Live via GitHub Pages vanaf `main`: elke push naar `main` staat meteen op de telefoon.

## Structuur
Geen build-stap. Native ES-modules, Preact + htm uit `vendor/`. `index.html` is enkel een schil die `main.js` laadt.

| Bestand | Inhoud |
|---|---|
| `logic.js` | Alle rekenregels. Puur: geen scherm, geen opslag, `today` komt altijd als argument binnen |
| `migrate.js` | Zet data van de oude app (`budget-v1`) om. Verandert de oude data nooit |
| `store.js` | localStorage, ongedaan maken, back-up maken en lezen |
| `main.js` | Start, tabs Nu en Uitgaven, jaaroverzicht, beheer van panelen |
| `add.js` | Noteren en aanpassen, bijwerken na een pauze |
| `plan.js` | Tabs Plan en Geleend, en hun panelen |
| `start.js` | Eerste keer, import, back-up terugzetten |
| `parts.js` | Gedeelde bouwstenen: `Sheet`, `Money`, `Row`, iconen, `eur()` |
| `context.js` | Preact-context: `S`, `today`, `act`, `open`, `close` |
| `sw.js` | Offline cache, netwerk eerst |

Rekenwerk hoort in `logic.js`, niet in een scherm.

## Data
- Bedragen zijn hele centen, datums `JJJJ-MM-DD`, maanden `JJJJ-MM`.
- Sleutels: `budget-v2` (huidig), `budget-v2-vorige` (vorige versie), `budget-v2-voor-import`, `budget-v1` (oude app, nooit aanraken). Onder `/test/` wordt het `budget-v2-test`.
- Wijzig de toestand enkel via `act(fn)` / `store.update(fn)`. Die controleert met `L.problem()` en geeft ongedaan maken terug.
- Een nieuw veld moet optioneel zijn (zoals `S.loans || []`), anders openen bestaande gegevens en back-ups niet meer. Breid `problem()` mee uit.
- `tx.kind`: `out`, `refund`, `in`, `deposit`, `save`, `move`, `loan`. `cents` is altijd positief; `kind` (bij leningen `flow`) bepaalt de richting.

## Rekenregels
- Vrij = inkomen - vaste kosten - storting - sparen - deel voor jaarkosten. De rest van de maand wordt per dag over de weken verdeeld.
- Weken lopen van maandag tot zondag binnen de maand; een stuk van 1 of 2 dagen hoort bij de week ernaast.
- Elke maand begint opnieuw: overschot en tekort gaan niet mee.
- Een transactie met `planId` hoort bij het plan en telt niet als gewone uitgave, ook niet in het jaaroverzicht.
- Planregels hebben `versions` met `from` en eventueel `to`. Vroegere maanden mogen nooit veranderen. `setVersion` behoudt een bestaande `to`, tenzij je zelf `to` meegeeft.
- Een schatting (`est`) telt mee tot `closed[maand]` waar is.
- Saldo = laatste ijkpunt (`checks`) + alles erna. Vaste bedragen gaan vanzelf af op hun dag, schattingen niet. `noBal` telt niet mee in het saldo. Een rekening zonder ijkpunt telt vanaf 0.
- Jaarkosten (`S.yearly`, optioneel): `yearlyAt` loopt alle maanden af en geeft per maand het deel dat opzij gaat. Een betaling heeft `yearId`, komt uit het potje en telt niet als gewone uitgave. `closed[maand]` rondt een keer af; het verschil komt in die maand terecht.
- Spaardoel met `by` (maand): `goalNeed` rekent het maandbedrag uit bij bewaren.
- Lenen is geen uitgave en laat het weekbedrag ongemoeid.

## Tests
`npm install` (eenmalig), dan `npm test`.
- `tests/rules.test.js`: alle rekenregels, met onderaan de eerder gevonden fouten.
- `tests/smoke.test.js`: klikt met jsdom door de echte app.

Nieuwe rekenregel of bug: eerst een falende test, dan de code.

## Werkwijze
- Eerst bevindingen of opties tonen, pas aanpassen na akkoord van de gebruiker. Kleine diffs.
- Push pas naar `main` als de gebruiker dat vraagt.
- Verhoog `VERSION` in `sw.js` bij elke publicatie. Zet een nieuw bestand ook in `FILES`, anders werkt de app offline niet.
- Schermtekst, commentaar en commits in het Nederlands (nl-BE), zonder em-dashes.
- Kleuren via de CSS-variabelen in `style.css`, licht en donker allebei nakijken. Lettertypes: Bricolage Grotesque en Outfit.
- jsdom is geen Safari: test wijzigingen aan start of `sw.js` ook op de iPhone.
