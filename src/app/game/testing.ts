import type { Card, CardTier } from '../models/card.model';
import type { Element } from '../models/element.model';
import type { GameState } from '../models/game.model';
import type { PlayerState } from '../models/player.model';
import { createInitialGameState } from './deck-builder';

/** Helper per i test del motore: partono da una partita vera e fissano solo ciò che serve. */
let nextId = 0;

export function card(element: Element, tier: CardTier = 'base', extra: Partial<Card> = {}): Card {
  return { id: `t${nextId++}`, element, tier, ...extra };
}

export function spellCard(spellId: string): Card {
  return card('fire', 'spell', { spellId });
}

export function residue(): Card {
  return card('residium', 'residium', { expiresAt: 'fine' });
}

/** Turno dell'host in fase Azione, bacchette vuote, mani vuote. */
export function gameState(
  host: Partial<PlayerState> = {},
  guest: Partial<PlayerState> = {},
  patch: Partial<GameState> = {},
): GameState {
  const wand = { handleSocket: null, bodySocket: null, tipSlot: null };
  const base = createInitialGameState({ name: 'Host', wand }, { name: 'Guest', wand });
  return {
    ...base,
    currentTurn: 'host',
    phase: 'azione',
    players: {
      host: { ...base.players.host, hand: [], ...host },
      guest: { ...base.players.guest, hand: [], ...guest },
    },
    ...patch,
  };
}

/** Tutte le carte presenti nella partita, ovunque siano. */
export function allCards(state: GameState): Card[] {
  const players = Object.values(state.players).flatMap((p) => [
    ...p.hand,
    ...p.deck,
    ...p.discards,
    ...(p.pendingCollect ?? []),
    ...p.pendingSpells.map((s) => s.card),
    ...(p.wand.tipSlot ? [p.wand.tipSlot] : []),
  ]);
  return [
    ...players,
    ...state.commonDeck,
    ...state.commonDiscards,
    ...state.fonteElementale,
    ...state.advancedDeck,
    ...state.advancedDiscards,
    ...state.residiumDeck,
  ];
}
