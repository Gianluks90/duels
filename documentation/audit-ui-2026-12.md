# Duels — Audit UI/flusso/animazioni (Fase 1)

> Data: 2026-12-18. Nessuna modifica al codice: solo lettura + `ng build` e `ng test` come baseline.
> Riferimenti: `documentation/duels-piano-rinnovamento.md`, `documentation/rulebook/v2/rules.md` (sez. 4).

## 0. Sintesi

- Il §0 del piano è **confermato**, con **2 correzioni** (sotto) e **1 domanda di regola** (sez. 5).
- Le animazioni di zona oggi sono **tutte stilizzate sul posto** (pop/fade/scale), nessuna è un movimento A→B. Molte transizioni **non hanno alcuna animazione** (scarti, combinazioni, incantesimi).
- Le durate CSS↔TS duplicate sono **8 coppie**, più **3 keyframe duplicati** tra `board.component.scss` e `board-compact.component.scss`.
- La board è ~50% duplicata: lo stesso template mano/bacchetta/Fonte esiste due volte (desktop e compact).
- Baseline: 850 kB main (212 kB trasferiti), chunk `board-component` 226 kB. 38/38 test verdi.

### Correzioni al §0 del piano

1. **Il tooltip ha già il touch.** `TooltipDirective` gestisce `touchstart` (tap = apre/chiude), tap fuori chiude, `focusin/focusout` e Esc. Quindi i `[appTooltip]` (24 nel template) **non** sono un problema touch. I veri buchi sono altri (sez. 4).
2. **Non esiste alcun `title=` nativo** nell'app: l'unico meccanismo di aiuto contestuale è `appTooltip`.

Confermato: Angular 22, nessuna libreria di animazione, test solo Vitest/jsdom (2 spec: `turn-engine`, `deck-builder`), nessun `safe-area`/`viewport-fit`/`touch-action`/`overscroll`/`hover: hover`, `prefers-reduced-motion` presente **solo** in `home.component.scss:29`, audio con `HTMLAudioElement` (`audio.volume = ...`), solo 2 fx (`fonteReveal`, `handDraw`), flip finto (`scale: 0 1`).

## 1. Transizioni di zona e come sono animate oggi

Sorgente eventi: `derive-events.ts` (9 tipi in `game-event.model.ts`). Handler: `animation-queue.service.ts`.

| Transizione | Evento | Animazione oggi |
|---|---|---|
| Pesca a fine turno (mazzo → mano), propria e avversario | `cardsDrawn` source `hand` | `hand-card-draw` 420 ms: pop sul posto (scale 0.7→0.05 orizz.→1, translate 14px), scaglionato 120 ms. **Non parte dal mazzo.** Suono `handDraw` per carta |
| Raccolta: 2 carte dal mazzo comune → coppia scelta | `pendingCollect` (non è un evento) | Nessuna animazione di ingresso. Solo `collect-mana-bonus` 0.6 s sul bonus manico (rivelato dopo 900 ms, `collectBonusRevealed`) |
| Raccolta: carta tenuta → pila scarti propria | `cardsDrawn` source `collect` (+ diff) | Come la pesca: pop sul posto. Il mazzo comune che si svuota non ha alcun movimento |
| Raccolta: mana accumulato | `cardsDrawn` | Pop sul posto |
| Mano → punta bacchetta | `wandTipFilled` + ghost `toTip` | Uscita dalla mano: fade+salita 60px (`hand-card-vanish` 1 s) sul ghost. Ingresso nel pannello: pulse 20 ms che attiva una `transition` (margin-bottom). **Solo il proprio pannello** |
| Mano → asta/manico | `wandSocketFilled` + ghost `toSocket` | Idem punta |
| Punta scade a fine turno (→ scarti comuni) | `wandTipVanished` | Fade/salita 1 s (`board__wand-peek` / `board-compact-wand-peek-vanish` 600 ms). Solo proprio pannello |
| Congelamento/Residuo scade (mano → fuori) | `cardVanished` | Ghost fermo + `hand-card-vanish` 1 s. Solo propria mano; per l'avversario nessuna animazione |
| Fonte Arcana: nuovo slot rivelato | `fonteRevealed` | Pop sul posto (`board__card--drawing`) + suono `fonteReveal`. Il mazzo Base/Avanzato non si muove |
| Carta avversaria rivelata (Occhio) | nessuno (swap `@if` dorso→faccia) | `card-reveal-pop` 500 ms (scale+brightness) |
| Flip di una carta (`revealed` cambia) | — | `card-flip` 300 ms, `scale: 0 1` finto, swap volto a 150 ms |
| **Combinazione** (2 base in mano → avanzata in Fonte; carte consumate) | nessuno | **Nessuna animazione di uscita** delle carte consumate (scompaiono di scatto); solo il pop del nuovo slot Fonte |
| **Lancio incantesimo** (mano → coda → scarti) | nessuno | **Nessuna animazione** per la carta, per i costi pagati scartando, né per il passaggio negli scarti |
| **Scarto della mano a fine turno** | nessuno | **Nessuna animazione**: la mano sparisce e compare la nuova |
| Rimescolata (mazzo ← scarti) | nessuno | Nessun evento derivabile oggi (il reducer non scrive un contatore): andrebbe aggiunto |
| Danno / cura / scudo / veleno | `damageDealt` ecc. | Flash + numero nel HUD (`hp-damage-flash`, `hud-damage-number`, 1000 ms) |
| Emote | `lastEmote` (non è un evento di gioco) | Fumetto 5000 ms |

Note utili alle fasi 4 e 6:
- Gli eventi **non portano né origine né destinazione**: servono nuovi eventi (o estensione) per scarto, combinazione, lancio, pesca dalla pila giusta, raccolta, rimescolata.
- `cardVanished` e i 4 segnali bacchetta sono **filtrati su `myRole`**: l'avversario non ha animazioni di bacchetta né di carte scadute. Anche la sua mano vede solo il pop di pesca.
- Esiste già il pattern "animazione proattiva prima della scrittura" (`addVanishingGhost`, `markExpiringSoon`): utile ma da non estendere, andrà assorbito dal flyer layer.
- Le carte della mano hanno `transform` occupato dal ventaglio inline (`handCardStyle`): la ragione per cui gli `@keyframes` attuali usano `scale`/`translate`/`top` standalone. Il flyer layer in `position: fixed` aggira il problema.
- `sync()` salta già l'animazione se `turnNumber` salta di >1 o il tab era nascosto: da riusare.

## 2. Coppie durata CSS ↔ costante TS (da allineare a mano oggi)

| # | Costante TS | Valore | CSS corrispondente |
|---|---|---|---|
| 1 | `EMOTE_BUBBLE_DURATION_MS` (animation-queue) | 5000 | `hud-emote-bubble-enter-up/-down` 5000ms in `player-hud.component.scss:252` **e** `board-compact.component.scss:249` |
| 2 | `VANISH_DURATION_MS` | 1000 | `hand-card-vanish 1s` (`board.component.scss:351`) |
| 3 | `VANISH_DURATION_MS` (riuso) | 1000 | `board-compact-wand-peek-vanish` **600ms** e `board-compact-wand-overlay-vanish` **600ms**: **già disallineati** (TS tiene il ghost 1000 ms, il CSS finisce a 600 ms) |
| 4 | `DRAW_DURATION_MS` | 420 | `hand-card-draw 420ms` (`board.component.scss:774`) |
| 5 | `DRAW_STAGGER_MS` | 120 | `--draw-delay` impostato dal template + `AudioService.playFx` `intervalMs` default 120 |
| 6 | `CARD_FLIP_HALF_MS` (card.component.ts) | 150 | `card-flip 300ms` |
| 7 | `FLASH_DURATION_MS` (player-hud.component.ts) | 1000 | `hp-damage-flash 1000ms` + `hud-damage-number 1000ms` |
| 8 | `WAND_ENTER_TRANSITION_MS` | 20 | trucco "forza una transition" (margin-bottom) |
| — | `COLLECT_BONUS_REVEAL_DELAY_MS` | 900 | `collect-mana-bonus 0.6s` (non coppia stretta, ma legata) |
| — | `autoAdvanceDelayMs` in `board.component.ts` | 500/2000/`VANISH_DURATION_MS` | tarata a mano su animazioni (vedi sez. 5) |

Keyframe **duplicati** tra `board.component.scss` e `board-compact.component.scss`: `hud-emote-bubble-enter-up/-down` (ammesso nel commento a riga 478) e `card-reveal-pop` (usata da entrambi, definita solo nel desktop: da verificare se il compact la risolve). Altre durate non TS ma da tokenizzare: `deck-trigger-pulse 2.6s`, `tracker-pulse 2s`, `tracker-pending-blink 1.2s`, `board-compact-phase-pulse 2s`.

## 3. Duplicazione layout normale ↔ compact

Layout scelto da `BoardLayoutService.tier()` (`mobile <640`, `tablet 640–1023`, `desktop ≥1024`); `desktop` ha il suo template, `mobile` e `tablet` condividono il compact.

| | Righe | Note |
|---|---|---|
| `board.component.html` | 1944 | Desktop `@if` righe 7–966; compact `@else` righe ~966–1935 |
| `board.component.ts` | 1818 | ~170 membri `protected`; logica di rendering e azioni mescolate |
| `board.component.scss` | 892 | Desktop |
| `board-compact.component.scss` | 899 | Compact (supera il budget scss di 7 kB, vedi sez. 6) |

**Parti duplicate a livello di template** (stessa informazione, markup diverso `board__*` vs `board-compact__*`):
- Mano propria e dell'avversario (carte, ghost di sparizione, pop di pesca, dorsi, `revealing`).
- Mazzi/scarti per giocatore (`app-deck` + `appTooltip` + apertura pile dialog).
- Bacchetta punta/asta/manico (pannello desktop vs peek/overlay compact).
- Fonte Arcana: Residuo, mazzo Base/Avanzato, 4 slot, scarti, con gli stessi hover combo.
- HUD giocatore (HP, scudo, veleno, avatar, emote): desktop usa `app-player-hud`, compact **lo riscrive** con `board-compact__hp-*` e `board-compact__identity-*` (+ funzioni `compactHpPercent` ecc.).
- Barra fasi: `app-phase-tracker` (desktop) vs `board-compact__phase-bar` custom (con `compactNextPhase`, pulsante e toolbar proprie).
- Raccolta: pannello desktop (righe ~540–600) vs `board-compact__central-content` (~1353–1420).

**Già condiviso**: `CardComponent`, `DeckComponent`, `app-player-hud` (solo desktop), `TooltipDirective`, tutti i dialog, `AnimationQueueService`, `GameStateService`, `derive-events`, tutta la logica di azione (`holdAtTip`, `openSocketDialog`, `keepCard`, `combine*`, `advancePhase`...).

**Duplicato in TS**: 4 `ResizeObserver` con `effect()` ad-hoc per le tracce compact (+ 2 desktop = **6 effect di misura**), `compactHandCardStyle`/`compactHandSpacing` vs `handCardStyle`/`handSpacing`, `compactHpPercent`/`compactShieldPercent`/`compactDisplayedHp` vs la logica interna di `player-hud`, larghezze `compact*CardWidth`.

**Nota sull'architettura (per la Fase 2)**: i due layout differiscono davvero nella *disposizione* (centro contestuale Raccolta/Fonte, wand peek, riga mano+bacchetta in tablet), non solo nelle misure. Il riuso realistico è per componenti figli (mano, bacchetta, zona Fonte, mazzi, HUD, fasi) con un input `layout`/classe host, lasciando nella board solo l'orchestrazione dei due disegni.

## 4. Dipendenze da hover / tooltip senza equivalente touch

Il tooltip (`appTooltip`) copre touch e tastiera, ma **solo se l'elemento è focalizzabile o tappabile**. Punti reali da sistemare:

1. **Evidenziazione combo della Fonte** (`mouseenter/leave`): `board.component.html` righe 364–365 (Residuo, `onResiduoHover`) e 450–451 (carte Fonte, `onFonteHover`); `onFonteHoverEnd` in `board.component.ts:1465`. Su touch non esiste alcun modo di vedere le basi gold/blue. Su tastiera neppure (nessun `focus`). Il layout compact (mobile/tablet) **non ha proprio l'handler**: `mouseenter/leave` compaiono solo nel template desktop (verificato con grep sull'intero file). Quindi su telefono l'evidenziazione combo non esiste affatto.
2. **Tooltip su elementi non focalizzabili** (carte in `app-deck`, ricetta in `recipeTip`, token mana raccolta): su tastiera `focusin` non scatta. Da verificare caso per caso con AXE.
3. **Tap sul trigger del tooltip e azione insieme**: `onTouchStart` apre il tooltip e il click successivo fa l'azione (es. apertura pile dialog): comportamento da provare su telefono vero.
4. **Descrizioni delle fasi** (`turnPhaseDescription`) sono SOLO in tooltip sui pallini del tracker: informazione fondamentale per un nuovo giocatore e raggiungibile solo tappando un pallino (e `tabindex=0` su un `role=listitem`, da rivedere con AXE).
5. `:hover` in `board.component.scss:553` e `player-hud.component.scss:157`: da portare sotto `@media (hover: hover)` per evitare l'hover "appiccicato" su touch.
6. `(touchstart)` della direttiva: non è `passive`; senza `touch-action` esplicito può interferire con lo scroll.

## 5. Mappa del flusso del turno (6 fasi, `rules.md` sez. 4)

Auto-avanzamento: effect in `board.component.ts:938`, condizione `autoAdvanceReady`, ritardo `autoAdvanceDelayMs`. Solo `azione` ha il pulsante «Prosegui» (`canAdvancePhase`). Tracker: `app-phase-tracker` (desktop) / `board-compact__phase-bar`.

| Fase | Cosa vede il giocatore | Azioni legali | Come si avanza | Ambiguità |
|---|---|---|---|---|
| **Attesa** (4.1) | Non è mai persistita: durante il turno avversario il tracker mostra le fasi *dell'avversario* | Aprire pile, log, grimorio, regolamento, emote | — | Non c'è un indicatore esplicito «turno dell'avversario»: solo l'HUD attivo (`identity--active`) e la fase in tracker |
| **Preparazione** (4.2) | Effetti già risolti: veleno, scioglimento Congelamento | Nessuna | **Auto**, dopo 2000 ms fissi | I 2 s sono "tempo per notare" ma nessun testo spiega cosa è successo; il pulsante Prosegui è disabilitato senza motivo |
| **Raccolta** (4.3) | Compact: pannello centrale con «pesca 2». Desktop: bottone sul mazzo comune (`deck-trigger-pulse`) | `drawTwo`, poi `keepCard(una)` o `keepMana` | **Auto 500 ms** dopo `hasCollectedThisTurn`, mai prima | **Il regolamento dice «se lo desidera»**, ma la UI non offre alcun modo di saltare la Raccolta: il turno resta fermo finché non si pesca. Il motore (`advanceTurnPhase`) lo permetterebbe. Da decidere: è voluto? (nel piano non si cambiano le regole: segnalo solo) |
| **Azione** (4.4) | Mano, bacchetta, Fonte; menu azioni per carta (`handCardMenuItems`) | Combinare (Fonte), tenere in punta, incastonare asta/manico, lanciare incantesimi, aprire combine dialog | **Manuale**: «Prosegui» | Non c'è un riepilogo di cosa è ancora possibile; `disabled` muto per azioni non permesse; il pulsante Prosegui è sempre uguale a prescindere da cosa si è fatto |
| **Incantesimo** (4.5) | Incantesimi in coda come puntini dorati nel tracker; effetti già risolti all'ingresso | Nessuna | **Auto**, 2000 ms fissi | Anche senza incantesimi in coda attende 2 s; danno/cura/scudo si vedono solo come flash sull'HUD |
| **Finale** (4.6) | Residuo in scadenza sparisce; mano nuova | Nessuna | **Auto**, 500 ms (1000 ms se c'è un Residuo che scade) | La mano scartata e la nuova mano compaiono senza movimento; con 500 ms la transizione è quasi invisibile |

Altre osservazioni sul flusso:
- Il giocatore non ha **mai** un testo che dica «tocca a te / cosa fare adesso»: le descrizioni stanno nei tooltip dei pallini.
- Le fasi auto-avanzano con ritardi arbitrari (500/2000 ms) sulla **base di animazioni** (VANISH, reveal-pop): le fasi 4 e 6 ridurranno la dipendenza (le durate verranno dalla WAAPI).
- Il bot di debug (`debug-guest`) ha ritardi propri (`DEBUG_BOT_PHASE_DELAY_MS`) e un effect proprio: va tenuto fuori dalla pulizia della Fase 2 o spostato in un servizio.
- Retry dell'auto-avanzamento (`advancePhaseWithRetry`, 1 retry dopo 1 s): se fallisce due volte il turno resta bloccato **senza avviso** all'utente.

## 6. Baseline (`ng build`, 2026-12-18)

| Chunk | Raw | Trasferito |
|---|---|---|
| **Initial total** | **866.80 kB** | **215.24 kB** |
| `main` | 850.70 kB | 212.11 kB |
| `styles` | 16.10 kB | 3.13 kB |
| `board-component` (lazy) | **226.14 kB** | 37.85 kB |
| chunk senza nome (Firebase/Firestore verosimilmente) | 196.57 kB | 45.01 kB |
| `index` | 156.95 kB | 51.07 kB |
| `profile-component` | 63.21 kB | 14.47 kB |
| `collection-component` | 28.28 kB | 5.92 kB |
| `home-component` | 22.76 kB | 5.29 kB |

Warning di budget SCSS (già presenti, non regressioni): `board-compact` 11.20 kB (budget 4), `board` 10.53 kB, `player-hud` 9.80 kB, `grimoire-dialog` 8.18 kB, `rulebook-dialog` 5.89 kB, `friends` 4.51 kB, `result` 4.91 kB.

Test: `ng test`: 2 file, **38 test passati** (`turn-engine.spec`, `deck-builder.spec`). **Nessuno** copre `derive-events`, `AnimationQueueService` né componenti.

Obiettivo di non regressione per le fasi successive: initial ≤ ~870 kB; `board-component` non deve crescere in modo netto dopo la Fase 2 (dovrebbe scendere); PixiJS (Fase 6) deve stare in chunk lazy a parte.

## 7. Rischi e decisioni da prendere prima di procedere

1. **Raccolta senza «salta»** — RISOLTO (2026-12-18): la Raccolta è obbligatoria, «se lo desidera» in `rules.md` 4.3 era un refuso. Il comportamento attuale della UI è corretto; nessuna azione «salta» da aggiungere.
2. **`derive-events` non ha test**: la Fase 4 aggiunge eventi, quindi creo prima uno spec con casi di caratterizzazione (inizio Fase 2 o 4.1).
3. **Eventi mancanti per i movimenti A→B** (RISOLTO: ok a nuovi campi in `GameState`/`firestore.rules`; ok animazioni sobrie anche per l'avversario): scarto (mano/bacchetta → pila), combinazione, lancio incantesimo, raccolta, rimescolata (richiede un contatore scritto dal reducer, come `handDrawBatchId`). Per quelli che il reducer non espone, servono nuovi campi nello `GameState`, che toccano `game/` e `firestore.rules`: **conferma che va bene**.
4. **Animazioni dell'avversario**: oggi quasi assenti. Il piano le prevede sobrie (4.2 punto 4): confermo che va bene mostrare dorsi che volano anche per la sua bacchetta.
5. **Test su dispositivo**: non posso verificare iOS/Android né il comportamento audio su iPhone; lo segnalerò a fine Fase 3.
6. **Compact `card-reveal-pop`**: definita solo in `board.component.scss`, usata anche in compact; funziona perché gli stili sono caricati insieme (`styleUrls` con due file), ma va tenuta in mente quando si spezza la board.

## 8. Cosa NON ho verificato

- Nessuna prova visiva (non avvio il dev server, come da preferenza): tutto da lettura del codice.
- Il conteggio righe/blocchi nella sez. 3 è approssimato dal grep dei prefissi `board__`/`board-compact__`.
