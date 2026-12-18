# Duels — Piano di pulizia e rinnovamento (UI, flusso, animazioni, effetti)

> Documento da dare a Claude Code. Obiettivo: far sentire Duels **vivo e chiaro** prima del test con gli amici (inizio 2027), senza riscrivere ciò che funziona.
> Prima di toccare qualsiasi regola o flusso leggi `documentation/rulebook/v2/rules.md`: è l'unica fonte autorevole. Questo piano **non** propone modifiche al regolamento.

## 0. Contesto e problemi da risolvere

Sintomi segnalati dall'utente:

1. Il gioco sembra **vecchio e statico**: le carte cambiano zona con dei **fade**, non con movimenti.
2. I **mazzi** sono solo dorsi posizionati: non hanno spessore né "peso" da mazzo.
3. Il **flusso del turno è ostico**: non è sempre chiaro cosa si può/deve fare adesso.
4. Mancano **effetti scenici** (incantesimi, danno, cura, scudo...) che l'utente non sa sviluppare.
5. **Mobile** da migliorare.

Stato attuale rilevato (esplorazione del repo, da riverificare nella Fase 1):

- Animazioni: pipeline già buona e da **mantenere** → `deriveGameEvents(prev, next)` (`src/app/game/derive-events.ts`) → `AnimationQueueService` (`src/app/services/animation-queue.service.ts`) → segnali overlay letti dai template. Le animazioni sono `@keyframes` CSS con durate **duplicate** in costanti TS (`VANISH_DURATION_MS`, `DRAW_DURATION_MS`, `EMOTE_BUBBLE_DURATION_MS`, ...) tenute allineate a mano.
- Nessuna libreria di animazione nelle dipendenze (solo Angular 22, CDK, Firebase, `peerodactyl`, `trystero`, `marked`). Test: Vitest + jsdom. Niente Playwright/Storybook/axe-core.
- Flip carta finto (`scale: 0 1`) in `components/card/card.component.scss`.
- `pages/board/board.component.html` (~95 KB) e `board.component.ts` (~93 KB) contengono sia il layout normale sia il **compact** (classi `board-compact__*`) duplicato. `BoardLayoutService` distingue mobile/tablet/desktop.
- Mobile: `100dvh` e `theme-color` ok; **assenti** `env(safe-area-inset-*)`, `viewport-fit=cover`, `prefers-reduced-motion`, `@media (hover: hover)`, `touch-action`. L'evidenziazione combo della Fonte usa `mouseenter/mouseleave` (non esiste su touch).
- Audio: `AudioService` con `HTMLAudioElement`, `volume` impostato via proprietà (da verificare: iOS Safari lo ignora), solo 2 fx (`fonteReveal`, `handDraw`).
- Viewport troppo bassi (<600px di altezza, es. telefono in landscape) sono volutamente bloccati da `UnsupportedViewportComponent`: **non cambiare questa scelta**.

## Regole di lavoro (valgono per ogni fase)

- Rispetta `CLAUDE.md` e `.claude/CLAUDE.md`: componenti standalone **senza** `standalone: true`, `ChangeDetectionStrategy.OnPush`, `input()`/`output()`, `@if/@for/@switch`, niente `ngClass`/`ngStyle` (usa binding `class`/`style`), niente `@HostBinding/@HostListener` (oggetto `host`), segnali e `computed()`, `inject()`, `NgOptimizedImage` per immagini statiche, **AXE + WCAG AA**.
- `game/` resta logica pura: niente Angular, niente I/O Firestore.
- Nuove transizioni animate = nuovo caso in `deriveGameEvents` + handler in `AnimationQueueService`. **Vietato** aggiungere `effect()` ad-hoc in `board.component.ts`.
- Lo stato grezzo resta sempre immediato; le animazioni sono solo overlay (mai una copia ritardata dello stato).
- Nessuna nuova dipendenza senza averla motivata nel report di fase (peso nel bundle, alternative native considerate). Eccezione già approvata in questo piano: PixiJS per il livello effetti (Fase 6), **caricato in lazy** solo sulla route della partita.
- Ogni fase: `ng build` e `ng test` verdi, nessuna regressione visiva sulle funzioni esistenti.
- **Non fare commit né push**: l'utente usa GitHub Desktop. Lascia le modifiche non committate e proponi alla fine di ogni fase un messaggio di commit.
- Lavora una fase per volta e fermati a fine fase con un breve report (cosa cambiato, cosa verificato, cosa resta incerto) in attesa del via.

---

## Fase 1 — Audit (nessuna modifica al codice)

Produci un report breve (`documentation/audit-ui-2026-12.md`) che confermi o corregga i fatti del §0 e aggiunga:

- [ ] Elenco di ogni punto in cui una carta cambia zona (mano, mazzi, scarti, bacchetta punta/asta/manico, Fonte Arcana, Residuo, raccolta) e **come** viene animata oggi (fade, ghost, nessuna animazione).
- [ ] Tutte le coppie "durata CSS ↔ costante TS" da allineare a mano.
- [ ] Mappa di cosa è condiviso e cosa è duplicato tra layout normale e compact in `board.component.html/.ts/.scss`.
- [ ] Tutti i punti che dipendono da hover, da `title`/tooltip o da `mouseenter/leave` e non hanno equivalente touch.
- [ ] Mappa del flusso del turno: per ognuna delle 6 fasi (da `rules.md`), cosa vede il giocatore, quali azioni sono legali, come si avanza (pulsante, auto-avanzamento, ritardi) e dove il flusso è ambiguo.
- [ ] Peso attuale del bundle (`ng build` con stats) come baseline.

**Fatto quando:** il report esiste e l'utente lo ha letto.

## Fase 2 — Pulizia strutturale (zero cambiamenti visibili)

Scopo: rendere le fasi successive economiche.

- [ ] **Spezzare la board** in componenti presentazionali (OnPush, `input()/output()`): mano, bacchetta (punta/asta/manico), zona Fonte/Residuo, mazzi e scarti, HUD giocatore, barra fasi. Il layout normale e il compact devono riusare **gli stessi componenti** variando solo presentazione (CSS/`host` class), eliminando il template duplicato dove possibile.
- [ ] Spostare logica non di rendering fuori da `board.component.ts` in servizi component-scoped o funzioni pure testabili.
- [ ] Nessun cambio di comportamento: stessi test, stessi risultati; aggiungi spec dove estrai logica.

**Fatto quando:** `board.component.html` e `.ts` sono sensibilmente più piccoli, il compact non duplica più il template della mano/bacchetta, tutto verde, aspetto identico.

## Fase 3 — Fondamenta mobile e accessibilità (piccole e visibili)

- [ ] `index.html`: aggiungi `viewport-fit=cover`; usa `env(safe-area-inset-*)` nei padding di barre/pulsanti in basso e in alto della board e dei dialog.
- [ ] **Hover → touch**: sostituisci l'evidenziazione combo (`onFonteHover`, `onResiduoHover`, ecc.) con un pattern che funzioni su touch (tap per selezionare/anteprima, pressione lunga o secondo tap per dettaglio carta) e mantieni l'hover solo dentro `@media (hover: hover)`. Tutto raggiungibile anche da tastiera, con focus visibile.
- [ ] `touch-action` e `overscroll-behavior: contain` dove serve per evitare scroll/pull-to-refresh accidentali durante il gioco.
- [ ] `prefers-reduced-motion`: un unico mixin/token globale nel design system; sotto reduced-motion i movimenti diventano cambi di stato istantanei o dissolvenze brevi, e il livello effetti (Fase 6) si spegne.
- [ ] **Audio**: passa agli fx via Web Audio API (`AudioContext` + `GainNode`, buffer decodificati una volta) così volume e latenza funzionano anche su iOS; mantieni musica, toggle e persistenza attuali. Non aggiungere Howler. Verifica comportamento prima/dopo e segnala cosa non puoi verificare senza un iPhone vero.
- [ ] Includi nel report una checklist di test manuali su telefono reale (iPhone e Android) per l'utente.

**Fatto quando:** nessun elemento essenziale è sotto notch/gesture bar, ogni informazione ottenuta con hover è ottenibile con tap, reduced-motion è rispettato, AXE senza nuove violazioni.

## Fase 4 — Linguaggio di movimento: le carte "volano", i mazzi "pesano"

Obiettivo: tutte le transizioni di zona diventano **movimenti misurati da A a B**, non fade.

### 4.1 Infrastruttura
- [ ] **`ZoneAnchorService`** (root o component-scoped sulla board): le zone (mazzo, scarti, mano, bacchetta punta/asta/manico, Fonte, Residuo — di entrambi i giocatori) registrano il proprio elemento; il servizio restituisce i `DOMRect` correnti.
- [ ] **Flyer layer**: overlay a schermo (`position: fixed`, `pointer-events: none`, `aria-hidden`) in cui `AnimationQueueService` crea una carta "volante" che anima da rect sorgente a rect destinazione con la **Web Animations API** (`element.animate()`), usando `animation.finished` (promise) invece di `setTimeout`/durate duplicate in CSS.
- [ ] Nuovi `GameEvent` (o estensione degli esistenti in `game-event.model.ts`): spostamento carta con zona di origine/destinazione e, per le carte dell'avversario, dorso. Aggiorna `deriveGameEvents` + test.
- [ ] Per ogni carta che vola: la destinazione mostra la carta reale solo all'arrivo (nessun doppione, nessun salto); se il tab era in background o l'evento è vecchio, salta l'animazione (come già fa `sync()` con `hiddenSincePreviousSync`).
- [ ] Una sola **fonte di verità per le durate**: costanti TS usate dalla WAAPI; dove resta CSS, la durata viene da custom property impostata da TS. Rimuovi i commenti "deve combaciare con @keyframes".

### 4.2 Movimenti da implementare (in quest'ordine)
1. Pesca: dal mazzo alla mano, scaglionata, con ventaglio che si riassesta.
2. Gioco dalla mano a bacchetta (punta/asta/manico) e a Fonte/Residuo.
3. Scarto: dalla mano o dalla bacchetta alla pila scarti, con lieve rotazione casuale deterministica (seed dall'id carta, non `Math.random` a ogni render).
4. Raccolta e carte dell'avversario (dorsi) con lo stesso linguaggio, più sobrio.
5. Flip reale: `rotateY` con `perspective` e `backface-visibility` al posto dello scale finto, dove la carta si rivela.
6. Sparizione carte temporanee (Congelamento/Residuo) coerente con il nuovo linguaggio.

Specifiche di movimento: curve e durate nel design system come token (es. `--motion-card-fly`), easing con leggero overshoot all'arrivo, ombra che cresce a metà volo (la carta "si solleva"), nessuna animazione più lunga di ~500 ms per singola carta; più carte insieme sono scaglionate (come l'attuale `DRAW_STAGGER_MS`).

### 4.3 Mazzi con "peso"
Rivedi `components/deck/deck.component.*`:
- [ ] Spessore proporzionale al numero di carte: pila di layer sfalsati di 1–2 px, con tetto massimo; altezza che scende visibilmente quando si pesca.
- [ ] Bordo/spessore laterale ombreggiato, dorso sulla cima, lieve ombra a terra.
- [ ] Mazzo vuoto distinguibile (placeholder tratteggiato).
- [ ] Pila scarti: mostra la **faccia** dell'ultima carta, con leggero disordine nelle carte sotto.
- [ ] Animazione di mescolata quando il regolamento la prevede (due semi-mazzi che si intrecciano) — solo se esiste un evento reale a cui agganciarla.
- [ ] Contatore carte leggibile e accessibile (testo per screen reader, contrasto AA).

**Fatto quando:** in una partita non resta nessuna transizione di zona a solo fade; i mazzi mostrano la quantità a colpo d'occhio; `animation-queue.service.ts` non contiene più coppie durata-CSS/durata-TS duplicate; reduced-motion funziona.

## Fase 5 — Chiarezza del flusso (UX, non regole)

Prima di implementare, proponi in un breve documento (`documentation/ux-flusso-turno.md`) 2–3 opzioni con mockup testuali e **aspetta la scelta dell'utente**. Poi implementa quella scelta. Direzioni da valutare, tutte verificate contro `rules.md`:

- [ ] **"Cosa faccio adesso?"**: una riga sempre visibile (sotto/sopra la barra fasi) con l'istruzione contestuale della fase corrente (es. "Fase X: gioca fino a N carte oppure passa") e l'azione principale evidenziata.
- [ ] **Azioni legali evidenziate, illegali attenuate**: nelle carte in mano e nelle zone bersaglio, con motivo leggibile quando un'azione è disabilitata (non solo `disabled` muto).
- [ ] **Transizione di fase annunciata**: banner breve ("Il tuo turno", "Fase di Raccolta", "Turno dell'avversario") e barra fasi più esplicita; ridurre le ambiguità tra auto-avanzamento e avanzamento manuale (`advancePhase`).
- [ ] **Feedback immediato** a ogni azione (la carta vola, il contatore si aggiorna, suono breve) e **conferma** solo per azioni irreversibili.
- [ ] **Turno avversario leggibile**: indicatore di cosa sta facendo, log breve recente accessibile con un tap (esiste già `game-log`: valuta di riusarlo).
- [ ] **Primo ingresso**: mini-guida contestuale (tooltip/coach mark dismissibile, salvata in localStorage) per le 6 fasi, non un muro di testo. Riusa il contenuto del rulebook dialog.
- [ ] Tutto in i18n (`public/i18n/it.json` e `en.json`), tutto AXE/AA.

**Fatto quando:** un giocatore nuovo, senza leggere il regolamento, sa in ogni momento di che fase si tratta e quale azione è disponibile (da verificare con una partita di prova di 2–3 persone).

## Fase 6 — Effetti scenici (livello FX)

**Decisione architetturale (approvata): restare su web.** Unity/Unreal costerebbero una riscrittura totale, perderebbero Angular/Firestore/PWA, e produrrebbero build pesanti su mobile. Gli effetti si ottengono con un **livello canvas sopra la board**, guidato dagli stessi `GameEvent`.

- [ ] **`FxLayerComponent`** (OnPush, `aria-hidden`, `pointer-events: none`) con un canvas **PixiJS** a tutto schermo sopra la board, montato solo nella route della partita e caricato con `import()` dinamico (nessun peso sul resto dell'app). Pausa quando il tab è nascosto; si ferma sotto reduced-motion; toggle "Effetti" nelle opzioni (come audio, persistente).
- [ ] **`FxService`**: API semplice e tipata, es. `play(effectId, { from: Rect, to: Rect, element?: ElementId })`, che usa `ZoneAnchorService` per le coordinate. `AnimationQueueService` la chiama quando arrivano gli eventi (lancio spell, danno, cura, scudo, veleno, congelamento...).
- [ ] **Budget prestazioni**: 60 fps su un telefono di fascia media, tetto di particelle (es. ≤ 300 vive), pooling degli oggetti, risoluzione del canvas limitata a `devicePixelRatio ≤ 2`. Se i frame calano, degradazione automatica (meno particelle).
- [ ] **Effetti, a ondate**:
  1. *Impatto generico*: flash e scintille sul bersaglio + piccolo screen-shake (CSS transform sul contenitore, ≤ 150 ms, disattivato in reduced-motion).
  2. *Per elemento* (Fuoco, Acqua, Ghiaccio, Fulmine, Veleno, Luce, Oscurità, Terra, Aria, Lava — vedi `src/app/data/elements.ts`): proiettile/scia dal lanciatore al bersaglio e impatto con palette dell'elemento. Una funzione per elemento, parametrica, non un file per ogni spell.
  3. *Stati*: cura (particelle verdi/oro che salgono), scudo (anello/bolla), veleno (bolle), congelamento (cristalli che si formano sulla carta).
  4. *Ambiente*: scintille/polvere leggere sullo sfondo, ben sotto la soglia di distrazione.
- [ ] Gli effetti **non bloccano mai il gioco**: sono cosmetici, mai nel percorso critico; se Pixi non carica, la partita funziona come prima.
- [ ] Sound design minimo associato (vedi Fase 3, nuovi fx audio: lancio, impatto, cura).
- [ ] Alternativa da valutare nel report prima di implementare: effetti disegnati da un artista in **Rive/Lottie** (l'utente può farli produrre/comprare senza codice) per quelli molto stilizzati; Pixi resta per particelle e proiettili dinamici.

**Fatto quando:** gli elementi principali hanno un effetto riconoscibile, il budget prestazioni è rispettato su un telefono reale, e disattivando gli effetti il gioco è identico a prima.

## Fase 7 — Verifica prima del test con gli amici

- [ ] Aggiungi **Playwright** (solo dev dependency) con progetti di emulazione iPhone e Pixel: smoke test della board (avvio partita, pesca, gioco di una carta, avanzamento fase) e screenshot di riferimento per layout mobile/tablet/desktop.
- [ ] Controllo **AXE** automatizzato sulle pagine principali (`@axe-core/playwright`) e correzione delle violazioni.
- [ ] Prova di partita completa a due su rete reale (almeno un telefono) con P2P attivo e fallback Firestore; verifica che animazioni ed effetti non si desincronizzino tra i due client.
- [ ] Lista finale di problemi noti e priorità, da consegnare all'utente.

---

## Ordine consigliato e dipendenze

1 Audit → 2 Pulizia → 3 Mobile/accessibilità → 4 Movimento e mazzi → 5 Flusso → 6 Effetti → 7 Verifica.

- Le fasi 4 e 6 dipendono da 2 (componenti separati) e da `ZoneAnchorService` (4.1).
- La Fase 5 può partire in parallelo alla 4 dopo la scelta dell'utente sulla direzione UX.
- Se il tempo stringe, il minimo per il test di gennaio/febbraio è: **2 + 3 + 4 + (5 parziale: riga "cosa faccio adesso" + azioni legali evidenziate)**. La Fase 6 può slittare senza bloccare il test.

## Cose da NON fare

- Non cambiare il regolamento né le regole di turno.
- Non introdurre Unity/Unreal/Phaser/boardgame.io/XState/NgRx.
- Non aggiungere GSAP, Motion o Howler: la WAAPI e la Web Audio API nativa coprono i casi d'uso di questo piano.
- Non usare `effect()` ad-hoc per le animazioni nella board.
- Non committare né fare push.
- Non rendere obbligatorio nulla di cosmetico: ogni effetto è spegnibile.
