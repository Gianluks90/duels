import { DestroyRef, Injectable, inject, signal, type WritableSignal } from '@angular/core';
import type { GameState } from '../models/game.model';
import type { PlayerId } from '../models/player.model';
import type { Card } from '../models/card.model';
import type { GameEvent } from '../models/game-event.model';
import { deriveGameEvents } from '../game/derive-events';
import { AudioService } from './audio.service';
import { AuthService } from './auth.service';
import { TranslationService } from './translation.service';
import type { GameDoc } from './game.service';
import { EMOTE_CATALOG } from '../data/emotes';
import type { EmoteBubbleEvent, FlashEvent } from '../components/player-hud/player-hud.component';

/** Durata di visualizzazione del fumetto emote (Qualità della vita) prima che svanisca da solo —
 * decisa insieme all'utente in fase di design, non un valore arbitrario come le altre costanti di
 * questo file. Deve combaciare con la durata di @keyframes hud-emote-bubble-enter-up/-down in
 * player-hud.component.scss e board-compact.component.scss: quell'animazione CSS (pop d'ingresso +
 * deriva verso l'alto/basso + dissolvenza) è tarata per finire esattamente invisibile a questo
 * timeout, non prima — un valore diverso lì farebbe sparire il fumetto di scatto (animazione
 * ancora a metà) o lo terrebbe visibile ferma dopo il fade-out (animazione già conclusa). */
export const EMOTE_BUBBLE_DURATION_MS = 5000;

/** Durata dell'animazione di sparizione delle carte "temporanee" (Congelamento/Residuo,
 * Card.expiresAt) e della carta appena uscita dalla punta della bacchetta — deve combaciare con
 * @keyframes hand-card-vanish in board.component.scss. Esportata: board.component.ts la riusa per
 * allungare il ritardo di auto-avanzamento a Finale quando in mano c'è un Residuo in scadenza,
 * dandogli il tempo di sparire in vista prima che endTurn lo rimuova davvero. */
export const VANISH_DURATION_MS = 1000;
/** Ritardo prima di rivelare il bonus manico (1.4.3) su una coppia appena pescata in Raccolta, per
 * farlo notare invece di mostrarlo già risolto. */
const COLLECT_BONUS_REVEAL_DELAY_MS = 900;
/** Durata trascurabile per far scattare una transizione CSS (margin-bottom) invece di un salto secco
 * quando una carta arriva nella punta/asta/manico della bacchetta. */
const WAND_ENTER_TRANSITION_MS = 20;
/** Intervallo tra una carta e la successiva quando più carte arrivano insieme in mano (Fine turno,
 * Raccolta) — sia per il suono (stesso valore di AudioService.playFx, PlayFxOptions.intervalMs
 * default) sia per l'animation-delay CSS di board__hand-card--drawing, così il "colpo" sonoro e
 * quello visivo di ogni carta restano sincronizzati invece di essere due scaglionamenti indipendenti. */
const DRAW_STAGGER_MS = 120;
/** Durata dell'animazione di ingresso di una singola carta pescata — deve combaciare con @keyframes
 * hand-card-draw in board.component.scss. */
const DRAW_DURATION_MS = 420;

/** Carta "temporanea" già sparita dallo stato ma ancora mostrata come ghost, nella sua vecchia
 * posizione, finché l'animazione di sparizione non finisce — 'expiry' per Congelamento/Residuo
 * (Card.expiresAt, rilevata da un cardVanished event), 'toTip'/'toSocket' per un'azione deliberata
 * del giocatore (trattenuta alla punta, incastonata in asta/manico — marcata proattivamente da
 * BoardComponent PRIMA che lo stato grezzo cambi davvero, vedi addVanishingGhost). */
export interface VanishingGhost {
  card: Card;
  index: number;
  total: number;
  kind: 'expiry' | 'toTip' | 'toSocket';
}

function roleRecord<T>(value: T): Record<PlayerId, T> {
  return { host: value, guest: value };
}

/**
 * Deriva e pilota le animazioni di transizione del gioco: prende ogni nuovo GameState grezzo
 * (BoardComponent lo passa a `sync` non appena arriva da Firestore) e lo confronta col precedente
 * via deriveGameEvents, mantenendo un piccolo set di segnali "overlay" effimeri che il template
 * consulta ACCANTO allo stato grezzo (mai al posto suo) per mostrare cosa sta sparendo/comparendo/
 * lampeggiando. Lo stato grezzo (hp, mano, mazzi...) resta sempre immediato — è così che le
 * animazioni già funzionanti in questo progetto (vanish ghost, flash danno) hanno sempre
 * operato: un valore vero aggiornato subito più un overlay temporaneo derivato da un diff, non un
 * secondo GameState "ritardato" in parallelo (che duplicherebbe lo stato senza risolvere altro).
 *
 * Fornito a livello di BoardComponent (non root, vedi providers nel @Component) — un'istanza per
 * sessione di partita, così `previousRaw` non sopravvive al cambio pagina e non confonde una
 * partita nuova con l'ultimo stato di quella precedente.
 */
@Injectable()
export class AnimationQueueService {
  private readonly audio = inject(AudioService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(TranslationService);
  private readonly destroyRef = inject(DestroyRef);

  private previousRaw: GameState | null = null;
  /** `sentAt` dell'ultima GameDoc.lastEmote già processata — a differenza di previousRaw (un intero
   * GameState) qui basta un timestamp: "nuova emote" significa solo "sentAt è cambiato da quando ho
   * guardato l'ultima volta", v. syncEmote. `undefined` (non null) finché syncEmote non è mai stato
   * chiamato: distingue "primo GameDoc di sempre" (mai vista NESSUNA emote, ok mostrarla) da "nessuna
   * emote ancora lanciata in partita" (lastEmote null, v. syncEmote) — undefined è anche il valore
   * che rende il primo lastEmote MAI un evento "nuovo" da animare quando si carica/ricarica la board
   * a metà partita (stesso spirito del guard `!prev` di sync() sotto: niente animazioni per uno stato
   * già vecchio visto per la prima volta). */
  private previousEmoteSentAt: number | null | undefined = undefined;
  private emoteCounter = 0;
  /** Emote già mostrate, per autore e `sentAt`: la stessa può arrivare via P2P e via Firestore. */
  private readonly shownEmotes = new Set<string>();
  private readonly emoteEventByRole = signal<Record<PlayerId, EmoteBubbleEvent | null>>(
    roleRecord(null),
  );
  private syncCounter = 0;
  /** true se il tab è stato in background (throttling dei timer del browser) da quando è stato
   * processato l'ultimo GameState — vedi sync(). */
  private hiddenSincePreviousSync = false;

  /** Id delle carte attualmente nella loro finestra d'ingresso in mano (Fine turno/Raccolta) → ritardo
   * in ms da applicare come animation-delay per scaglionarle (board__hand-card--drawing, vedi
   * onCardsDrawn) — copre sia le proprie carte sia quelle dell'avversario (dorsi inclusi, entrambi i
   * client vedono entrambe le mani rinnovarsi). */
  readonly drawingCards = signal<ReadonlyMap<string, number>>(new Map());
  readonly vanishingCardIds = signal<ReadonlySet<string>>(new Set());
  readonly vanishingGhosts = signal<readonly VanishingGhost[]>([]);
  readonly revealedBonusIds = signal<ReadonlySet<string>>(new Set());
  private readonly tipEnteringByRole = signal<Record<PlayerId, boolean>>(roleRecord(false));
  private readonly tipVanishingByRole = signal<Record<PlayerId, Card | null>>(roleRecord(null));
  private readonly bodyEnteringByRole = signal<Record<PlayerId, boolean>>(roleRecord(false));
  private readonly handleEnteringByRole = signal<Record<PlayerId, boolean>>(roleRecord(false));
  private readonly damageEventByRole = signal<Record<PlayerId, FlashEvent | null>>(
    roleRecord(null),
  );
  private readonly healEventByRole = signal<Record<PlayerId, FlashEvent | null>>(roleRecord(null));
  private readonly shieldEventByRole = signal<Record<PlayerId, FlashEvent | null>>(
    roleRecord(null),
  );
  private readonly poisonDamageEventByRole = signal<Record<PlayerId, FlashEvent | null>>(
    roleRecord(null),
  );

  constructor() {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') this.hiddenSincePreviousSync = true;
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    this.destroyRef.onDestroy(() =>
      document.removeEventListener('visibilitychange', onVisibilityChange),
    );
  }

  tipEnteringFor(role: PlayerId | null): boolean {
    return role ? this.tipEnteringByRole()[role] : false;
  }

  tipVanishingFor(role: PlayerId | null): Card | null {
    return role ? this.tipVanishingByRole()[role] : null;
  }

  bodyEnteringFor(role: PlayerId | null): boolean {
    return role ? this.bodyEnteringByRole()[role] : false;
  }

  handleEnteringFor(role: PlayerId | null): boolean {
    return role ? this.handleEnteringByRole()[role] : false;
  }

  damageEventFor(role: PlayerId | null): FlashEvent | null {
    return role ? this.damageEventByRole()[role] : null;
  }

  healEventFor(role: PlayerId | null): FlashEvent | null {
    return role ? this.healEventByRole()[role] : null;
  }

  shieldEventFor(role: PlayerId | null): FlashEvent | null {
    return role ? this.shieldEventByRole()[role] : null;
  }

  poisonDamageEventFor(role: PlayerId | null): FlashEvent | null {
    return role ? this.poisonDamageEventByRole()[role] : null;
  }

  emoteEventFor(role: PlayerId | null): EmoteBubbleEvent | null {
    return role ? this.emoteEventByRole()[role] : null;
  }

  /**
   * Chiamato da BoardComponent (ngOnInit, stesso listenToGame di sync() sopra) ad ogni nuovo
   * GameDoc — a differenza di sync(), la sorgente qui è `doc.lastEmote` (un campo transiente sul
   * documento partita, non parte di GameState/deriveGameEvents, v. GameService.sendEmote), quindi
   * non passa dal diff di deriveGameEvents. `sentAt` (non l'emoteId) decide se è "nuova": due lanci
   * consecutivi della STESSA emote restano comunque rilevabili. Nessun filtro per ruolo (a
   * differenza di sync()): il fumetto va mostrato sia sul proprio pannello (si è mandata da sé) sia
   * su quello dell'avversario, mai solo uno dei due.
   *
   * Un mittente silenziato (auth.profile()?.mutedEmotesFrom, v. UserProfile) non produce alcun
   * fumetto: soppresso qui, silenziosamente, PRIMA di toccare qualunque segnale — chi silenzia non
   * scrive mai nulla su Firestore per farlo, e chi viene silenziato non se ne accorge in alcun modo
   * (nessun eco verso il mittente).
   */
  syncEmote(doc: GameDoc): void {
    const emote = doc.lastEmote;
    const isFirstCall = this.previousEmoteSentAt === undefined;
    const alreadySeen = !!emote && emote.sentAt === this.previousEmoteSentAt;
    this.previousEmoteSentAt = emote?.sentAt ?? null;
    if (!emote || alreadySeen || isFirstCall) return;

    this.showEmote(doc, emote);
  }

  /** Fumetto di un'emote da qualunque canale (P2P o Firestore). */
  showEmote(doc: GameDoc, emote: NonNullable<GameDoc['lastEmote']>): void {
    const key = `${emote.by}:${emote.sentAt}`;
    if (this.shownEmotes.has(key)) return;
    this.shownEmotes.add(key);

    const senderUid = emote.by === 'host' ? doc.hostId : doc.guestId;
    if (senderUid && (this.auth.profile()?.mutedEmotesFrom ?? []).includes(senderUid)) return;

    const definition = EMOTE_CATALOG.find((def) => def.id === emote.emoteId);
    if (!definition) return;
    const text = this.i18n.t(`collection.emoteCatalog.${definition.id}.text`);

    this.emoteCounter++;
    const bubble: EmoteBubbleEvent = { id: this.emoteCounter, text };
    this.emoteEventByRole.update((rec) => ({ ...rec, [emote.by]: bubble }));

    const timer = setTimeout(() => {
      this.emoteEventByRole.update((rec) =>
        rec[emote.by]?.id === bubble.id ? { ...rec, [emote.by]: null } : rec,
      );
    }, EMOTE_BUBBLE_DURATION_MS);
    this.destroyRef.onDestroy(() => clearTimeout(timer));
  }

  drawDelayMsFor(cardId: string): number {
    return this.drawingCards().get(cardId) ?? 0;
  }

  isDrawing(cardId: string): boolean {
    return this.drawingCards().has(cardId);
  }

  /** Marca proattivamente carte già in mano come "in sparizione imminente" (Residuo in scadenza a
   * Finale, regolamento 2.5/4.5) — usata dall'auto-avanzamento fase in BoardComponent PRIMA di
   * chiamare davvero endTurn, così l'animazione CSS gioca mentre la carta è ancora nell'array reale,
   * invece di dover ricorrere a un ghost quando sparirà per davvero (vedi onCardVanished sotto, che
   * la ripulisce senza crearne uno). */
  markExpiringSoon(cardIds: readonly string[]): void {
    if (cardIds.length === 0) return;
    this.vanishingCardIds.update((set) => new Set([...set, ...cardIds]));
  }

  /** Marca proattivamente una carta come "in sparizione" dalla mano PRIMA che lo stato grezzo la
   * rimuova davvero — usato dalle azioni dirette del giocatore (holdAtTip, socketElement) che sanno
   * già cosa sta per succedere, a differenza di una sparizione "di sorpresa" (Congelamento sciolto
   * nell'endTurn dell'avversario), rilevata invece da un cardVanished event via sync(). */
  addVanishingGhost(ghost: VanishingGhost): void {
    this.vanishingGhosts.update((list) => [...list, ghost]);
    const timer = setTimeout(() => {
      this.vanishingGhosts.update((list) => list.filter((g) => g.card.id !== ghost.card.id));
    }, VANISH_DURATION_MS);
    this.destroyRef.onDestroy(() => clearTimeout(timer));
  }

  /**
   * Chiamato da BoardComponent ogni volta che arriva un nuovo GameState grezzo da Firestore.
   * `myRole` filtra gli eventi bacchetta (tip/asta/manico), oggi animati solo per il proprio
   * pannello, mai per quello dell'avversario (board.component.html non lega mai tipEntering ecc. ai
   * pannelli opponentTip/Body/Handle).
   *
   * Se il salto rispetto all'ultimo GameState osservato è troppo grande per essere raccontato con
   * un'animazione sensata (più di un turno intero, o il tab era in background — reconnect dopo
   * assenza) non genera alcun evento: lo stato grezzo, letto altrove direttamente, mostra comunque
   * subito la situazione reale, semplicemente senza animarne la transizione.
   */
  sync(next: GameState, myRole: PlayerId | null): void {
    const prev = this.previousRaw;
    const stale = !!prev && (next.turnNumber - prev.turnNumber > 1 || this.hiddenSincePreviousSync);
    this.hiddenSincePreviousSync = false;
    this.previousRaw = next;

    if (!prev || stale) return;

    this.applyEvents(deriveGameEvents(prev, next), myRole);
  }

  private applyEvents(events: readonly GameEvent[], myRole: PlayerId | null): void {
    if (events.length === 0) return;
    this.syncCounter++;
    const flashId = this.syncCounter;

    for (const event of events) {
      switch (event.type) {
        case 'cardsDrawn':
          this.onCardsDrawn(event.cards);
          break;
        case 'cardVanished':
          // vanishingGhosts/vanishingCardIds sono renderizzati SOLO nella sezione della propria mano
          // (board.component.html non ha un equivalente per quella dell'avversario) — senza questo
          // filtro, una Congelamento sciolta nella mano dell'AVVERSARIO produceva comunque un ghost,
          // mostrato per errore come se stesse sparendo dalla propria mano.
          if (event.role === myRole) this.onCardVanished(event.card, event.index, event.total);
          break;
        case 'fonteRevealed':
          this.audio.playFx('fonteReveal');
          this.stageDrawingCards(event.cards);
          break;
        case 'wandTipFilled':
          if (event.role === myRole) this.pulseEntering(this.tipEnteringByRole, event.role);
          break;
        case 'wandTipVanished':
          if (event.role === myRole) this.onWandTipVanished(event.role, event.card);
          break;
        case 'wandSocketFilled':
          if (event.role === myRole) {
            const target =
              event.slot === 'body' ? this.bodyEnteringByRole : this.handleEnteringByRole;
            this.pulseEntering(target, event.role);
          }
          break;
        case 'collectBonusRevealed':
          this.onCollectBonusRevealed(event.cardIds);
          break;
        case 'damageDealt':
          this.setFlashEvent(this.damageEventByRole, event.role, event.amount, flashId);
          break;
        case 'healed':
          this.setFlashEvent(this.healEventByRole, event.role, event.amount, flashId);
          break;
        case 'shieldGained':
          this.setFlashEvent(this.shieldEventByRole, event.role, event.amount, flashId);
          break;
        case 'poisonDamageDealt':
          this.setFlashEvent(this.poisonDamageEventByRole, event.role, event.amount, flashId);
          break;
      }
    }
  }

  /** Pesca di carte (Fine turno/endTurn, Raccolta/keepCard-keepMana) — un ingresso scaglionato
   * carta-per-carta invece di farle comparire tutte insieme: ogni carta riceve il proprio ritardo
   * (DRAW_STAGGER_MS * indice nel batch) sia per l'animazione (stageDrawingCards sotto, condivisa
   * con onFonteRevealed) sia per il suono (un solo playFx per carta, invece del precedente burst con
   * `times`), così il "tac" sonoro arriva sincronizzato con l'atterraggio visivo di QUELLA carta
   * specifica invece che essere scollegato da cosa si vede. */
  private onCardsDrawn(cards: readonly Card[]): void {
    cards.forEach((card, i) => {
      const soundTimer = setTimeout(
        () => this.audio.playFx('handDraw', { times: 1 }),
        i * DRAW_STAGGER_MS,
      );
      this.destroyRef.onDestroy(() => clearTimeout(soundTimer));
    });
    this.stageDrawingCards(cards);
  }

  /** Segnala `cards` come "in ingresso" (board__card--drawing, letto da board.component.html via
   * cardIsDrawing/cardDrawDelayMs) per la durata scaglionata dell'animazione, poi le ripulisce tutte
   * insieme — condivisa da onCardsDrawn (pesca in mano) e onFonteRevealed (nuovo slot in Fonte
   * Arcana): stesso gesto visivo di ingresso, sorgenti dell'evento diverse. Non suona nulla: il
   * suono, quando previsto, resta responsabilità del chiamante (per carta in onCardsDrawn, un solo
   * colpo in onFonteRevealed). */
  private stageDrawingCards(cards: readonly Card[]): void {
    if (cards.length === 0) return;

    const delays = new Map(this.drawingCards());
    cards.forEach((card, i) => delays.set(card.id, i * DRAW_STAGGER_MS));
    this.drawingCards.set(delays);

    const ids = cards.map((c) => c.id);
    const clearTimer = setTimeout(
      () => {
        this.drawingCards.update((map) => {
          const next = new Map(map);
          ids.forEach((id) => next.delete(id));
          return next;
        });
      },
      (cards.length - 1) * DRAW_STAGGER_MS + DRAW_DURATION_MS,
    );
    this.destroyRef.onDestroy(() => clearTimeout(clearTimer));
  }

  private onCardVanished(card: Card, index: number, total: number): void {
    const alreadyShown = this.vanishingCardIds();
    if (alreadyShown.has(card.id)) {
      // Già segnalata proattivamente (Residuo in scadenza a Finale, vedi l'effect di
      // auto-avanzamento in board.component.ts) — qui si ripulisce solo il flag, l'animazione ha
      // già giocato mentre la carta era ancora davvero in mano.
      this.vanishingCardIds.update((set) => {
        const next = new Set(set);
        next.delete(card.id);
        return next;
      });
      return;
    }

    // Sparizione "di sorpresa" (es. Congelamento sciolto nell'endTurn dell'avversario): nessun
    // "prima" da cui animare, resta come ghost nella sua vecchia posizione.
    this.vanishingGhosts.update((list) => [...list, { card, index, total, kind: 'expiry' }]);
    const timer = setTimeout(() => {
      this.vanishingGhosts.update((list) => list.filter((g) => g.card.id !== card.id));
    }, VANISH_DURATION_MS);
    this.destroyRef.onDestroy(() => clearTimeout(timer));
  }

  private onWandTipVanished(role: PlayerId, card: Card): void {
    this.tipVanishingByRole.update((rec) => ({ ...rec, [role]: card }));
    const timer = setTimeout(() => {
      this.tipVanishingByRole.update((rec) => ({ ...rec, [role]: null }));
    }, VANISH_DURATION_MS);
    this.destroyRef.onDestroy(() => clearTimeout(timer));
  }

  private pulseEntering(target: WritableSignal<Record<PlayerId, boolean>>, role: PlayerId): void {
    target.update((rec) => ({ ...rec, [role]: true }));
    const timer = setTimeout(
      () => target.update((rec) => ({ ...rec, [role]: false })),
      WAND_ENTER_TRANSITION_MS,
    );
    this.destroyRef.onDestroy(() => clearTimeout(timer));
  }

  private onCollectBonusRevealed(cardIds: readonly string[]): void {
    const timer = setTimeout(() => {
      this.revealedBonusIds.update((set) => new Set([...set, ...cardIds]));
    }, COLLECT_BONUS_REVEAL_DELAY_MS);
    this.destroyRef.onDestroy(() => clearTimeout(timer));
  }

  /** Condivisa da damageDealt/healed/shieldGained: stesso schema, solo il segnale di destinazione
   * cambia — ognuno dei tre resta un Record<PlayerId, FlashEvent|null> indipendente (PlayerHudComponent
   * fa il dedup sull'id per ciascuno dei suoi 3 input separatamente, vedi watchFlashEvent lì). */
  private setFlashEvent(
    target: WritableSignal<Record<PlayerId, FlashEvent | null>>,
    role: PlayerId,
    amount: number,
    id: number,
  ): void {
    target.update((rec) => ({ ...rec, [role]: { id, amount } }));
  }
}
