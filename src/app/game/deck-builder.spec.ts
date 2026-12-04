import { createInitialGameState, drawUpTo } from './deck-builder';
import { allCards, card } from './testing';

const wand = { handleSocket: null, bodySocket: null, tipSlot: null };
const newGame = () => createInitialGameState({ name: 'A', wand }, { name: 'B', wand });

describe('setup della partita (regolamento 1)', () => {
  it('prepara i mazzi comuni (1.1)', () => {
    const state = newGame();
    expect(state.commonDeck).toHaveLength(60);
    expect(state.residiumDeck).toHaveLength(8);
    expect(state.fonteElementale).toHaveLength(4);
    expect(
      state.fonteElementale.length + state.advancedDeck.length + state.advancedDiscards.length,
    ).toBe(20);
    expect(state.advancedDiscards.map((c) => c.element).sort()).toEqual(['dark', 'light']);
  });

  it('assegna 2 carte per ciascun mana speciale (3.2)', () => {
    const specials = newGame().commonDeck.flatMap((c) => c.specialMana ?? []);
    expect(specials.sort()).toEqual([
      'chaotic',
      'chaotic',
      'prismatic',
      'prismatic',
      'vital',
      'vital',
    ]);
  });

  it('dà a ogni giocatore 20 PS, 5 carte in mano e 2 basi per elemento (1.2, 1.3, 1.6)', () => {
    for (const player of Object.values(newGame().players)) {
      expect(player.hp).toBe(20);
      expect(player.hand).toHaveLength(5);
      const bases = [...player.hand, ...player.deck].filter((c) => c.tier === 'base');
      expect(bases.map((c) => c.element).sort()).toEqual(
        ['air', 'air', 'earth', 'earth', 'fire', 'fire', 'water', 'water'].sort(),
      );
    }
  });

  it('non crea id duplicati', () => {
    const ids = allCards(newGame()).map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('drawUpTo (1.7)', () => {
  it('pesca dalla cima senza toccare gli scarti se il mazzo basta', () => {
    const deck = [card('fire'), card('water'), card('air')];
    const discards = [card('earth')];
    const result = drawUpTo(deck, discards, 2);
    expect(result.drawn).toEqual(deck.slice(0, 2));
    expect(result.discards).toEqual(discards);
    expect(result.reshuffled).toBe(false);
  });

  it('rimescola gli scarti sotto le carte rimaste', () => {
    const last = card('fire');
    const result = drawUpTo([last], [card('water'), card('air')], 3);
    expect(result.drawn[0]).toEqual(last);
    expect(result.drawn).toHaveLength(3);
    expect(result.discards).toEqual([]);
    expect(result.reshuffled).toBe(true);
  });

  it('pesca quello che c’è se non bastano nemmeno gli scarti', () => {
    expect(drawUpTo([card('fire')], [], 5).drawn).toHaveLength(1);
  });
});
