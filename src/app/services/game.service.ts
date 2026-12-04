import { Injectable, inject } from '@angular/core';
import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  collection,
  where,
  orderBy,
  getDocs,
  limit,
  runTransaction,
  type Unsubscribe,
} from 'firebase/firestore';
import { FirebaseService } from './firebase.service';
import { FriendsService } from './friends.service';
import type { Wand } from '../models/wand.model';
import type { GameState } from '../models/game.model';
import type { UserProfile } from '../models/user.model';
import type { CardBackSkin, PlayerId } from '../models/player.model';
import { createInitialGameState } from '../game/deck-builder';

export interface GameDoc {
  id: string;
  status: 'waiting' | 'setup' | 'playing' | 'finished';
  hostId: string;
  hostName: string;
  hostPhoto: string | null;
  /** Snapshot di UserProfile.favoriteSpellIds preso al momento della creazione partita (stesso schema
   * di hostName/hostPhoto) — se l'host cambia i preferiti a metà partita, l'avversario continua a
   * vedere lo snapshot preso al join, non l'aggiornamento live. */
  hostFavoriteSpellIds: string[];
  /** Snapshot di UserProfile.cardBack preso al momento della creazione partita — stesso schema di
   * hostFavoriteSpellIds sopra. Letto da GameEngineService.tryStartGame() per popolare
   * PlayerState.cardBack (deck-builder.ts), l'unico punto che alimenta davvero il rendering del
   * dorso in game (CardComponent/DeckComponent). */
  hostCardBack: CardBackSkin;
  /** Snapshot di UserProfile.title preso al momento della creazione partita — stesso schema di
   * hostFavoriteSpellIds sopra (una variant-id, v. data/titles.ts, da risolvere in testo con
   * TranslationService.titleLabel; mai testo già pronto). Mostrato sul player-hud dell'avversario
   * durante il duello (Qualità della vita). */
  hostTitle: string | null;
  hostWand: Wand | null;
  hostReady: boolean;
  guestId: string | null;
  guestName: string | null;
  guestPhoto: string | null;
  /** Vedi hostFavoriteSpellIds — stesso snapshot-al-join, lato guest. */
  guestFavoriteSpellIds: string[];
  /** Vedi hostCardBack sopra — stesso snapshot-al-join, lato guest. */
  guestCardBack: CardBackSkin;
  /** Vedi hostTitle sopra — stesso snapshot-al-join, lato guest. */
  guestTitle: string | null;
  guestWand: Wand | null;
  guestReady: boolean;
  /** Achievements "Amichevole"/"Rivale" — true se host e guest erano amici al momento del join
   * (v. FriendsService.isFriend, verificato ESATTAMENTE anche lato regole Firestore riusando
   * isFriend() lì, non solo "plausibile" come il resto degli achievements). `false` fisso alla
   * creazione (nessun guest ancora, v. createGame/createDebugGame sotto), scritto per davvero solo
   * al join (joinGame). Letto da AuthService.applyGameStats a fine partita. */
  wasFriendDuel: boolean;
  createdAt: number;
  state: GameState | null;
  /** Ultima emote lanciata (Qualità della vita) — un campo transiente sul documento partita, non
   * parte di GameState/turn-engine: le emote sono chiacchiera in game, non regolamento, non passano
   * mai per GameEngineService.mutate/resolveVictory (v. sendEmote sotto). `sentAt` è la sorgente di
   * verità per "è una NUOVA emote" lato client (AnimationQueueService.syncEmote): un doppio invio
   * dello stesso emoteId aggiorna comunque sentAt, quindi resta rilevabile. null finché nessuno ha
   * mai lanciato un'emote in questa partita. */
  lastEmote: { by: PlayerId; emoteId: string; sentAt: number } | null;
  /** Protezione opzionale per la lobby pubblica (Qualità della vita) — "per disattenzione", non un
   * vero segreto: un documento 'waiting' è già leggibile da chiunque autenticato (vedi la regola su
   * games/{gameId}), quindi anche questo campo lo è. Basta a scoraggiare un ingresso casuale, non
   * regge a chi legge il documento direttamente invece che dalla UI — compromesso accettato
   * consapevolmente, la verifica server-side richiederebbe Cloud Functions. */
  password: string | null;
  /** Codice segreto della stanza P2P (peerodactyl), scritto dall'host solo dopo il join: finché la
   * partita è 'waiting' il documento è leggibile da chiunque, e il gameId è visibile in lobby.
   * Assente nei documenti creati prima dell'introduzione del canale P2P. */
  p2pCode?: string;
  /** Visibilità in lobby pubblica (Qualità della vita) — preferenza rispettata lato client
   * (listOpenGames() legge comunque tutte le 'waiting', home.component.ts nasconde quelle 'friends'
   * a chi non è amico dell'host), non un vero controllo server-side: le regole Firestore non possono
   * filtrare i risultati di una query (o tutta la query è permessa, o è negata), quindi con la query
   * unica esistente non è possibile negare la lettura solo per alcuni documenti. Stesso compromesso
   * già accettato per `password` — indipendente da essa: una partita può avere l'una, l'altra,
   * entrambe o nessuna delle due. */
  visibility: 'public' | 'friends';
}

export interface CreateGameOptions {
  password?: string;
  friendsOnly?: boolean;
}

@Injectable({ providedIn: 'root' })
export class GameService {
  private readonly db = inject(FirebaseService).db;
  private readonly friendsService = inject(FriendsService);

  generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join(
      '',
    );
  }

  async createGame(profile: UserProfile, options?: CreateGameOptions): Promise<string> {
    const gameId = this.generateRoomCode();
    const data: GameDoc = {
      id: gameId,
      status: 'waiting',
      hostId: profile.uid,
      hostName: profile.displayName,
      hostPhoto: profile.photoURL,
      hostFavoriteSpellIds: profile.favoriteSpellIds ?? [],
      hostCardBack: profile.cardBack,
      hostTitle: profile.title ?? null,
      hostWand: null,
      hostReady: false,
      guestId: null,
      guestName: null,
      guestPhoto: null,
      guestFavoriteSpellIds: [],
      guestCardBack: 'dark',
      guestTitle: null,
      guestWand: null,
      guestReady: false,
      // Nessun guest ancora: non c'è coppia da verificare. Il valore vero arriva al join, v. sotto.
      wasFriendDuel: false,
      createdAt: Date.now(),
      state: null,
      lastEmote: null,
      password: options?.password?.trim() || null,
      visibility: options?.friendsOnly ? 'friends' : 'public',
    };
    await setDoc(doc(this.db, 'games', gameId), data);
    return gameId;
  }

  /** Transazionale (non un getDoc+updateDoc separati) — con la lobby pubblica più persone possono
   * cliccare "entra" sulla stessa partita quasi in contemporanea: senza atomicità il secondo write
   * silenziosamente sovrascriverebbe il primo (stesso bug già risolto altrove nel progetto per lo
   * stesso motivo, vedi GameEngineService.mutate). Con la transazione, chi arriva secondo riceve
   * pulito 'game-full-or-started' invece di soppiantare il primo guest. */
  async joinGame(gameId: string, profile: UserProfile, password?: string): Promise<void> {
    const ref = doc(this.db, 'games', gameId);

    await runTransaction(this.db, async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists()) throw new Error('game-not-found');

      const data = snapshot.data() as GameDoc;
      if (data.status !== 'waiting') throw new Error('game-full-or-started');
      if (data.hostId === profile.uid) throw new Error('already-host');
      if (data.password && data.password !== password) throw new Error('wrong-password');

      // Achievements "Amichevole"/"Rivale" (wasFriendDuel) — una getDoc "normale" dentro la
      // transazione (non tx.get(), non fa parte del set letto atomicamente): la regola Firestore
      // rivalida comunque il valore al momento del write con lo stesso isFriend(), quindi non serve
      // atomicità qui, solo il valore giusto da proporre.
      const wasFriendDuel = await this.friendsService.isFriend(profile.uid, data.hostId);

      tx.update(ref, {
        guestId: profile.uid,
        guestName: profile.displayName,
        guestPhoto: profile.photoURL,
        guestFavoriteSpellIds: profile.favoriteSpellIds ?? [],
        guestCardBack: profile.cardBack,
        guestTitle: profile.title ?? null,
        wasFriendDuel,
        status: 'setup',
      });
    });
  }

  async setReady(gameId: string, role: 'host' | 'guest', wand: Wand): Promise<void> {
    const ref = doc(this.db, 'games', gameId);
    await updateDoc(ref, {
      [`${role}Wand`]: wand,
      [`${role}Ready`]: true,
    });
  }

  async setP2pCode(gameId: string, p2pCode: string): Promise<void> {
    await updateDoc(doc(this.db, 'games', gameId), { p2pCode });
  }

  /** Lancia un'emote via Firestore: ripiego quando il canale P2P non c'è o non conferma (v.
   * EmoteRelay). `sentAt` arriva dal chiamante, così un doppio recapito resta riconoscibile. Un plain
   * updateDoc come setReady sopra, non GameEngineService.mutate: non tocca mai `state`. Nessuna
   * regola Firestore dedicata: games/{gameId} già permette a host/guest di scrivere qualunque campo.
   * L'anti-spam (cooldown) è responsabilità del chiamante (board.component.ts). */
  async sendEmote(gameId: string, emote: NonNullable<GameDoc['lastEmote']>): Promise<void> {
    const ref = doc(this.db, 'games', gameId);
    await updateDoc(ref, { lastEmote: emote });
  }

  async createDebugGame(profile: UserProfile): Promise<string> {
    const gameId = this.generateRoomCode();
    const defaultWand: Wand = { handleSocket: null, bodySocket: null, tipSlot: null };
    const hostName = profile.displayName;
    const guestName = 'Avversario';
    const data: GameDoc = {
      id: gameId,
      status: 'playing',
      hostId: profile.uid,
      hostName,
      hostPhoto: profile.photoURL,
      hostFavoriteSpellIds: profile.favoriteSpellIds ?? [],
      hostCardBack: profile.cardBack,
      hostTitle: profile.title ?? null,
      hostWand: defaultWand,
      hostReady: true,
      guestId: 'debug-guest',
      guestName,
      guestPhoto: null,
      guestFavoriteSpellIds: [],
      guestCardBack: 'dark',
      // Variant-id sintetica, non in TITLE_CATALOG (mai vinta/equipaggiata per davvero, solo
      // etichetta) — risolta comunque in "Debug" via TranslationService.titleLabel grazie alla
      // voce collection.titleCatalog.debug.name, stessa via di ogni altro titolo reale.
      guestTitle: 'debug',
      guestWand: defaultWand,
      guestReady: true,
      // Il bot di debug non è mai un amico — e comunque escluso da isStatsGameParticipant() in
      // firestore.rules, come le altre statistiche.
      wasFriendDuel: false,
      createdAt: Date.now(),
      password: null,
      visibility: 'public',
      lastEmote: null,
      state: createInitialGameState(
        { name: hostName, wand: defaultWand, cardBack: profile.cardBack },
        { name: guestName, wand: defaultWand, cardBack: 'dark' },
      ),
    };
    await setDoc(doc(this.db, 'games', gameId), data);
    return gameId;
  }

  /** Cancella il documento partita — due usi distinti dietro la stessa scrittura: l'host che
   * annulla una partita ancora 'waiting' (HomeComponent.cancelGame) e chi preme "Esci" dalla pagina
   * Risultato a fine duello (ResultComponent.goHome), host o guest indifferentemente. Le regole
   * Firestore (games/{gameId}, allow delete) autorizzano l'host sempre, il guest solo se
   * status == 'finished' — mai su una partita ancora in corso, per non lasciare che chi perde
   * cancelli la partita sotto ai piedi dell'host prima che finisca. */
  async deleteGame(gameId: string): Promise<void> {
    await deleteDoc(doc(this.db, 'games', gameId));
  }

  async findMyWaitingGame(uid: string): Promise<string | null> {
    const q = query(
      collection(this.db, 'games'),
      where('hostId', '==', uid),
      where('status', '==', 'waiting'),
      limit(1),
    );
    const snapshot = await getDocs(q);
    return snapshot.empty ? null : snapshot.docs[0].id;
  }

  /** Lobby pubblica (Qualità della vita): ogni partita 'waiting' è già leggibile da chiunque
   * autenticato (vedi la regola su games/{gameId}, pensata originariamente solo per joinGame() sul
   * singolo ID) — questa query sfrutta la stessa regola senza bisogno di modificarla. Nessun filtro
   * hostId (a differenza di findMyWaitingGame sopra): qui servono le partite di TUTTI. */
  async listOpenGames(): Promise<GameDoc[]> {
    const q = query(
      collection(this.db, 'games'),
      where('status', '==', 'waiting'),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data() as GameDoc);
  }

  /** `onError`: le regole Firestore negano la lettura a chi non è host/guest della partita — senza un handler l'errore resterebbe silenzioso e `callback` non verrebbe più richiamato. */
  listenToGame(
    gameId: string,
    callback: (game: GameDoc | null) => void,
    onError?: () => void,
  ): Unsubscribe {
    return onSnapshot(
      doc(this.db, 'games', gameId),
      (snapshot) => {
        callback(snapshot.exists() ? (snapshot.data() as GameDoc) : null);
      },
      () => onError?.(),
    );
  }
}
