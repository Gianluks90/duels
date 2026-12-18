import { deriveGameEvents } from './derive-events';
import { card, gameState } from './testing';
import type { GameState } from '../models/game.model';
import type { PlayerState } from '../models/player.model';

/** Test di caratterizzazione: fissano il comportamento attuale prima di toccare la board. */
function withPlayer(state: GameState, role: 'host' | 'guest', patch: Partial<PlayerState>): GameState {
  return { ...state, players: { ...state.players, [role]: { ...state.players[role], ...patch } } };
}

describe('deriveGameEvents', () => {
  it('non produce eventi senza stato precedente', () => {
    expect(deriveGameEvents(null, gameState())).toEqual([]);
  });

  it('non produce eventi se nulla cambia', () => {
    const state = gameState();
    expect(deriveGameEvents(state, state)).toEqual([]);
  });

  it('pesca: segnala le sole carte nuove quando cambia il batch id', () => {
    const old = card('fire');
    const drawn = card('water');
    const prev = gameState({ hand: [old], handDrawBatchId: 0 });
    const next = withPlayer(prev, 'host', { hand: [old, drawn], handDrawBatchId: 1 });

    expect(deriveGameEvents(prev, next)).toEqual([
      { type: 'cardsDrawn', role: 'host', source: 'hand', cards: [drawn] },
    ]);
  });

  it('raccolta: cardsDrawn con source collect', () => {
    const kept = card('earth');
    const prev = gameState({ collectDrawBatchId: 0 });
    const next = withPlayer(prev, 'host', { hand: [kept], collectDrawBatchId: 1 });

    expect(deriveGameEvents(prev, next)).toEqual([
      { type: 'cardsDrawn', role: 'host', source: 'collect', cards: [kept] },
    ]);
  });

  it('carta temporanea sparita dalla mano: cardVanished con indice e totale', () => {
    const a = card('fire');
    const frozen = card('ice', 'freeze', { expiresAt: 'preparazione' });
    const prev = gameState({ hand: [a, frozen] });
    const next = withPlayer(prev, 'host', { hand: [a] });

    expect(deriveGameEvents(prev, next)).toEqual([
      { type: 'cardVanished', role: 'host', card: frozen, index: 1, total: 2 },
    ]);
  });

  it('carta normale sparita dalla mano: nessun evento (non è derivabile da un diff)', () => {
    const a = card('fire');
    const prev = gameState({ hand: [a] });
    const next = withPlayer(prev, 'host', { hand: [] });

    expect(deriveGameEvents(prev, next)).toEqual([]);
  });

  it('punta bacchetta: riempita e svuotata', () => {
    const tip = card('fire');
    const empty = gameState();
    const filled = withPlayer(empty, 'host', {
      wand: { ...empty.players.host.wand, tipSlot: tip },
    });

    expect(deriveGameEvents(empty, filled)).toEqual([
      { type: 'wandTipFilled', role: 'host', card: tip },
    ]);
    expect(deriveGameEvents(filled, empty)).toEqual([
      { type: 'wandTipVanished', role: 'host', card: tip },
    ]);
  });

  it('asta e manico incastonati', () => {
    const empty = gameState();
    const next = withPlayer(empty, 'guest', {
      wand: { ...empty.players.guest.wand, bodySocket: 'fire', handleSocket: 'water' },
    });

    expect(deriveGameEvents(empty, next)).toEqual([
      { type: 'wandSocketFilled', role: 'guest', slot: 'body', element: 'fire' },
      { type: 'wandSocketFilled', role: 'guest', slot: 'handle', element: 'water' },
    ]);
  });

  it('danno e cura derivano dal diff dei PS', () => {
    const prev = gameState({ hp: 20 });
    expect(deriveGameEvents(prev, withPlayer(prev, 'host', { hp: 15 }))).toEqual([
      { type: 'damageDealt', role: 'host', amount: 5 },
    ]);
    expect(deriveGameEvents(prev, withPlayer(prev, 'host', { hp: 23 }))).toEqual([
      { type: 'healed', role: 'host', amount: 3 },
    ]);
  });

  it('veleno: la quota di veleno è scorporata dal danno generico', () => {
    const prev = gameState({ hp: 20 });
    const next: GameState = {
      ...withPlayer(prev, 'host', { hp: 14 }),
      poisonDamageBatchId: prev.poisonDamageBatchId + 1,
      lastPoisonDamage: { role: 'host', amount: 2 },
    };

    expect(deriveGameEvents(prev, next)).toEqual([
      { type: 'damageDealt', role: 'host', amount: 4 },
      { type: 'poisonDamageDealt', role: 'host', amount: 2 },
    ]);
  });

  it('scudo: solo gli aumenti', () => {
    const prev = gameState();
    const up = withPlayer(prev, 'host', { tokens: { ...prev.players.host.tokens, shield: 3 } });

    expect(deriveGameEvents(prev, up)).toEqual([{ type: 'shieldGained', role: 'host', amount: 3 }]);
    expect(deriveGameEvents(up, prev)).toEqual([]);
  });

  it('Fonte Arcana: segnala le sole posizioni cambiate', () => {
    const prev = gameState();
    const fresh = card('fire');
    const next: GameState = {
      ...prev,
      fonteElementale: prev.fonteElementale.map((c, i) => (i === 2 ? fresh : c)),
    };

    expect(deriveGameEvents(prev, next)).toEqual([{ type: 'fonteRevealed', cards: [fresh] }]);
  });

  it('bonus manico rivelato sulla nuova coppia di raccolta', () => {
    const boosted = card('fire', 'base', { manaBonus: 1 });
    const plain = card('water');
    const prev = gameState();
    const next = withPlayer(prev, 'host', { pendingCollect: [boosted, plain] });

    expect(deriveGameEvents(prev, next)).toEqual([
      { type: 'collectBonusRevealed', role: 'host', cardIds: [boosted.id] },
    ]);
  });
});
