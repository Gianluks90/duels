# Rinnovamento UI — stato di avanzamento e ripresa

> Aggiornato: 2026-12-18. Piano: [duels-piano-rinnovamento.md](duels-piano-rinnovamento.md). Audit: [audit-ui-2026-12.md](audit-ui-2026-12.md).
> Leggi questo file per riprendere da un altro computer. Le note di Claude Code (memoria) sono locali alla macchina e NON ti seguono.

## Dove siamo

| Fase | Stato |
|---|---|
| 1 Audit | Fatta e committata. |
| 2 Pulizia strutturale | **A metà** (vedi sotto). |
| 3 Mobile/accessibilità | Da fare. |
| 4 Movimento e mazzi | Da fare. |
| 5 Flusso del turno | Da fare. |
| 6 Effetti (Pixi) | Da fare. |
| 7 Verifica (Playwright, AXE) | Da fare. |

## Fase 2 — fatto

Obiettivo: spezzare `pages/board/board.component.*` in componenti presentazionali, senza cambiare l'aspetto.

Estratti (tutti verificati a mano dall'utente su desktop, tranne la bacchetta compact da controllare):

- `components/card-tooltip` — tooltip ricco di una carta (era copiato 4 volte nel template). Stili nel mixin `src/styles/_rich-tooltip.scss`, incluso dalla board e dal componente (i tooltip vivono nell'overlay CDK, serve l'incapsulamento di chi dichiara il contenuto).
- `components/pile-button` — mazzo/scarti cliccabile (variante `hand`/`fonte`); sostituisce 10 blocchi button+app-deck e 15 `computed` della board.
- `directives/track-width.directive.ts` — larghezza di un elemento come signal; ha sostituito 6 `effect()` con `ResizeObserver`.
- `components/wand-panels` — bacchetta desktop (giocatore e avversario specchiato).
- `components/compact-wand` — bacchetta mobile/tablet (giocatore e avversario).
- `directives/drop-in.directive.ts` (caduta della carta nello slot, desktop) e `directives/pop-in.directive.ts` (scale-in, compact): animazioni Web Animations avviate alla **creazione** della carta, solo dopo il primo render, solo giocatore. Sostituiscono il vecchio impulso di 20 ms (`WAND_ENTER_TRANSITION_MS`, rimosso): se il render superava i 20 ms il segnale tornava falso e la carta compariva di botto.
- `AnimationQueueService`: rimossi i segnali `tip/body/handleEntering`. Gli eventi `wandTipFilled`/`wandSocketFilled` restano in `derive-events` per i voli della Fase 4.
- Test nuovi: `derive-events.spec.ts` (13 test di caratterizzazione), `wand-panels` e `compact-wand` (vedi `*.component.spec.ts`).

Numeri (baseline → ora): `board.component.html` 1944 → 998 righe; `board.component.ts` 1818 → 1514; `board-compact.component.scss` 899 → 670; chunk `board-component` 226 → 208 kB; bundle iniziale invariato (866 kB). 57 test verdi.

## Fase 2 — da fare (2b)

Nell'ordine consigliato, un componente alla volta e **controllo visivo dell'utente dopo ciascuno** (non c'è ancora Playwright):

1. **Mano** del giocatore, poi dell'avversario (desktop `handCardStyle` e compact `compactHandCardStyle` usano due ventagli diversi; il desktop ha anche action menu, ghost di sparizione, `board__card--drawing`, `--revealing`). È il pezzo più accoppiato.
2. **Zona Fonte/Residuo** (desktop `board__fonte-*`, compact `board-compact__central`).
3. **HUD compact** (identità giocatore/avversario in `board-compact__identity*`): oggi duplica la barra vita di `app-player-hud`; i due blocchi differiscono per pulsanti e ordine.
4. **Barra fasi compact** (`board-compact__phase-bar`) vs `app-phase-tracker`.
5. Spostare altra logica non di rendering fuori da `board.component.ts` (1514 righe, ancora molta).

Criterio di fine fase: `board.component.html/.ts` sensibilmente più piccoli, il compact non duplica più il template di mano/bacchetta, tutto verde, aspetto identico.

Trappole già incontrate (utili per i prossimi estratti):
- Gli stili della board sono incapsulati: spostando markup in un figlio vanno spostati anche gli SCSS. Selettori con antenati (`.board--tablet .x`, `.board-compact__cluster--player .x`) diventano `:host(.classe) .x` con classi sull'host (`side`, `tablet`) come negli ultimi due componenti.
- Gli `@keyframes` sono scoped al componente: se l'animazione si sposta, la sua keyframe va spostata con lei.
- Un figlio con `display: contents` lascia gli elementi interni come figli flex del genitore (usato per `app-pile-button` e `app-compact-wand`).
- Non usare segnali a impulso brevi per far partire animazioni: dipendono dal tempo di render. Usare Web Animations alla creazione dell'elemento.
- **Vitest**: se `ng test` fallisce con "Vitest failed to find the runner", cancellare `.angular/cache` e rilanciare.

## Decisioni e note da ricordare

- **Raccolta obbligatoria**: «se lo desidera» in `rules.md` 4.3 è un refuso (confermato dall'utente). La UI senza «salta» è corretta. Il testo di `rules.md` (riga ~106) e della dialog regolamento in-app andrebbe corretto; l'utente vuole anche testi più chiari sul fatto che la scelta è tra 3 carte (2 elementi + la carta mana). **Non ancora fatto.**
- **Nuovi campi in `GameState`/`firestore.rules`** ammessi per gli eventi di animazione (scarto, combinazione, lancio incantesimo, rimescolata, raccolta). Animazioni **sobrie anche per la bacchetta dell'avversario** ammesse.
- **Mazzi e scarti con carte vere (Fase 4.3, approvato)**: niente ombre finte; pila di carte/dorsi veri con `z-index` +1 e offset/scala di 1–2 px per carta, fino a un tetto (~12–15). Scarti: ultime 4–6 carte reali a faccia in su con rotazione disordinata deterministica (seed dall'id), sotto dorsi per spessore, in cima l'ultima scartata; l'altezza scende davvero quando si pesca. Mazzi e mano dell'avversario: solo dorsi, mai dati reali delle carte coperte. I voli (`ZoneAnchorService`) devono puntare alla cima reale della pila.
- **Commit**: Claude non committa di sua iniziativa; l'utente ha autorizzato esplicitamente i commit di Fase 1 e di questo stato. L'utente usa GitHub Desktop per il push.

## Problemi noti da portare alle fasi successive (dall'audit)

- Nel layout compact mazzi comuni/scarti e Fonte usano `app-deck` con `(click)` su elementi non pulsante: non raggiungibili da tastiera (Fase 3).
- L'evidenziazione combo della Fonte (`mouseenter/leave`) non esiste nel compact e non ha equivalente touch/tastiera (Fase 3).
- `prefers-reduced-motion`, `safe-area`, `touch-action` assenti (Fase 3). Le nuove direttive `drop-in`/`pop-in` non rispettano ancora reduced-motion.
- Durate CSS↔TS ancora duplicate altrove (`VANISH_DURATION_MS`, `DRAW_*`, flip carta, HUD): si risolvono in Fase 4.
- Il ghost di sparizione della punta nel compact dura 600 ms in CSS contro `VANISH_DURATION_MS` = 1000 ms in TS (già disallineati).
- Il retry dell'auto-avanzamento fase fallisce in silenzio dopo il secondo errore (Fase 5).

## Come riprendere

1. `git pull` (dopo il push da GitHub Desktop), `npm install`.
2. `npx ng build` e `npx ng test --no-watch` devono essere verdi (57 test).
3. Aprire una partita e controllare la bacchetta compact (mobile e tablet, anche ridimensionando la finestra): aspetto invariato, ingresso con scale-in, uscita con dissolvenza.
4. Dire a Claude Code: «Leggi documentation/rinnovamento-stato.md e prosegui con la 2b, partendo dalla mano del giocatore».
