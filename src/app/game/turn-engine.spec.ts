import { vi } from 'vitest';
import {
  advanceTurnPhase,
  applyPoison,
  castSpell,
  combineElements,
  combineResidue,
  combineSuperior,
  createSpell,
  holdAtTip,
  keepCard,
  keepMana,
  resolveVictory,
  socketElement,
  startCollect,
} from './turn-engine';
import type { Card } from '../models/card.model';
import { allCards, card, gameState, residue, spellCard } from './testing';

const noWand = { handleSocket: null, bodySocket: null, tipSlot: null };

afterEach(() => vi.restoreAllMocks());

describe('Raccolta (4.3)', () => {
  const collecting = () => startCollect(gameState({}, {}, { phase: 'raccolta' }), 'host');

  it('tenere una carta la mette nei propri scarti, l’altra nei comuni', () => {
    const state = collecting();
    const [kept, rejected] = state.players.host.pendingCollect!;
    const next = keepCard(state, 'host', kept.id);
    expect(next.players.host.discards).toContainEqual(kept);
    expect(next.commonDiscards).toContainEqual(rejected);
    expect(next.players.host.pendingCollect).toBeNull();
  });

  it('scartarle entrambe dà 1 mana in mano', () => {
    const next = keepMana(collecting(), 'host');
    expect(next.commonDiscards).toHaveLength(2);
    expect(next.players.host.hand.map((c) => c.tier)).toEqual(['mana']);
  });

  it('si raccoglie una sola volta per turno', () => {
    const done = keepMana(collecting(), 'host');
    expect(startCollect(done, 'host')).toBe(done);
  });

  it('chi non è di turno non raccoglie', () => {
    const state = gameState({}, {}, { phase: 'raccolta' });
    expect(startCollect(state, 'guest')).toBe(state);
  });

  it('il manico può dare +1 mana (1.4.3)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(collecting().players.host.pendingCollect!.map((c) => c.manaBonus)).toEqual([1, 1]);
  });
});

describe('combinazioni (2.3, 2.5)', () => {
  /** Partita con una sola carta nota nella Fonte Arcana. */
  const withFonte = (target: Card, host: Parameters<typeof gameState>[0]) =>
    gameState(host, {}, { fonteElementale: [target] });

  it('due basi danno la carta della Fonte, che viene rimpiazzata', () => {
    const hand = [card('fire'), card('air')];
    const target = card('thunder', 'advanced');
    const state = withFonte(target, { hand, discards: [] });
    const next = combineElements(state, 'host', 0, 'fire', 'air');
    expect(next.players.host.hand).toEqual([]);
    expect(next.players.host.discards).toEqual([target]);
    expect(next.commonDiscards).toEqual(hand);
    expect(next.fonteElementale).toHaveLength(1);
    expect(next.fonteElementale[0]).not.toEqual(target);
  });

  it('il Residuo fa da jolly e si consuma per sempre', () => {
    const jolly = residue();
    const state = withFonte(card('thunder', 'advanced'), { hand: [card('fire'), jolly] });
    const next = combineElements(state, 'host', 0, 'fire', 'air');
    expect(allCards(next).map((c) => c.id)).not.toContain(jolly.id);
  });

  it('le quattro basi danno un elemento potente, non uno avanzato (2.4)', () => {
    const hand = () => [card('fire'), card('water'), card('air'), card('earth')];
    const superior = withFonte(card('light', 'superior'), { hand: hand() });
    const advanced = withFonte(card('ice', 'advanced'), { hand: hand() });
    expect(combineSuperior(superior, 'host', 0).players.host.hand).toEqual([]);
    expect(combineSuperior(advanced, 'host', 0)).toBe(advanced);
  });

  it('due basi opposte danno un Residuo negli scarti', () => {
    const state = gameState({ hand: [card('fire'), card('water')], discards: [] });
    const next = combineResidue(state, 'host', 'fire', 'water');
    expect(next.residiumDeck).toHaveLength(7);
    expect(next.players.host.discards.map((c) => c.tier)).toEqual(['residium']);
  });

  it('non perde né duplica carte', () => {
    const state = gameState({ hand: [card('fire'), card('water')] });
    expect(allCards(combineResidue(state, 'host', 'fire', 'water'))).toHaveLength(
      allCards(state).length,
    );
  });

  it('senza gli elementi richiesti non succede nulla', () => {
    const state = withFonte(card('thunder', 'advanced'), { hand: [card('fire')] });
    expect(combineElements(state, 'host', 0, 'fire', 'air')).toBe(state);
  });
});

describe('incantesimi (5)', () => {
  it('crearne uno scarta la formula e mette la magia negli scarti (5.1)', () => {
    const state = gameState({ hand: [card('fire'), card('fire')], discards: [] });
    const next = createSpell(state, 'host', 'fire_bolt');
    expect(next.players.host.hand).toEqual([]);
    expect(next.players.host.discards.map((c) => c.tier)).toEqual(['base', 'base', 'spell']);
  });

  /** Lancia dalla mano dell'host e porta la partita in fase Incantesimo. */
  function castAndResolve(
    spellId: string,
    payment = [card('fire'), card('fire'), card('fire')],
    guest: Parameters<typeof gameState>[1] = {},
    host: Parameters<typeof gameState>[0] = {},
  ) {
    const spell = spellCard(spellId);
    const state = gameState({ ...host, hand: [spell, ...payment] }, { wand: noWand, ...guest });
    const cast = castSpell(
      state,
      'host',
      spell.id,
      payment.map((c) => c.id),
    );
    return { state, cast, resolved: advanceTurnPhase(cast, 'host') };
  }

  it('l’effetto arriva solo in fase Incantesimo (4.5)', () => {
    const { cast, resolved } = castAndResolve('fire_bolt');
    expect(cast.players.guest.hp).toBe(20);
    expect(resolved.phase).toBe('incantesimo');
    expect(resolved.players.guest.hp).toBe(19);
    expect(resolved.players.host.pendingSpells).toEqual([]);
  });

  it('serve abbastanza mana (3.1)', () => {
    const { state, cast } = castAndResolve('fire_bolt', [card('fire')]);
    expect(cast).toBe(state);
  });

  it('il mana prismatico vale 1 in più (3.2.1)', () => {
    const { state, cast } = castAndResolve('fire_bolt', [
      card('fire', 'base', { specialMana: 'prismatic' }),
    ]);
    expect(cast).not.toBe(state);
  });

  it('il mana caotico aggiunge 2 danni (3.2.3)', () => {
    const { resolved } = castAndResolve('fire_bolt', [
      card('fire', 'base', { specialMana: 'chaotic' }),
      card('fire'),
    ]);
    expect(resolved.players.guest.hp).toBe(17);
  });

  it('il mana vitale cura solo con magie di cura (3.2.2)', () => {
    const payment = () => [
      card('water', 'base', { specialMana: 'vital' }),
      card('water'),
      card('water'),
    ];
    const heal = castAndResolve('starter_balm', payment(), {}, { hp: 10 });
    const damage = castAndResolve('fire_bolt', payment(), {}, { hp: 10 });
    expect(heal.resolved.players.host.hp).toBe(13);
    expect(damage.resolved.players.host.hp).toBe(10);
  });

  it('l’asta riduce o aumenta il danno (1.4.2)', () => {
    const resisted = castAndResolve('fire_bolt', undefined, {
      wand: { ...noWand, bodySocket: 'fire' },
    });
    const vulnerable = castAndResolve('fire_bolt', undefined, {
      wand: { ...noWand, bodySocket: 'water' },
    });
    expect(resisted.resolved.players.guest.hp).toBe(20);
    expect(vulnerable.resolved.players.guest.hp).toBe(18);
  });

  it('lo scudo assorbe il danno (2.3.3)', () => {
    const { resolved } = castAndResolve('fire_bolt', undefined, {
      tokens: { shield: 3, poison: 0 },
    });
    expect(resolved.players.guest.hp).toBe(20);
    expect(resolved.players.guest.tokens.shield).toBe(2);
  });
});

describe('bacchetta (1.4)', () => {
  const endOwnTurn = (state: ReturnType<typeof gameState>) =>
    advanceTurnPhase({ ...state, phase: 'fine' }, state.currentTurn);

  it('la carta in punta sopravvive un turno e si consuma al successivo (1.4.1)', () => {
    const held = card('fire');
    let state = holdAtTip(gameState({ hand: [held] }), 'host', held.id);
    state = endOwnTurn(state); // fine del turno in cui è stata trattenuta
    expect(state.players.host.wand.tipSlot).toEqual(held);
    state = endOwnTurn(endOwnTurn(state)); // turno avversario, poi il proprio
    expect(state.players.host.wand.tipSlot).toBeNull();
    expect(state.commonDiscards).toContainEqual(held);
  });

  it('un incastonamento è permanente (1.4.4)', () => {
    const [first, second] = [card('fire'), card('water')];
    const socketed = socketElement(gameState({ hand: [first, second] }), 'host', first.id, 'body');
    expect(socketElement(socketed, 'host', second.id, 'body')).toBe(socketed);
  });
});

describe('turno (4)', () => {
  it('a fine turno scarta la mano, ne pesca 5 e passa il turno (4.6)', () => {
    const next = advanceTurnPhase(
      gameState({ hand: [card('fire')] }, {}, { phase: 'fine' }),
      'host',
    );
    expect(next.players.host.hand).toHaveLength(5);
    expect(next.currentTurn).toBe('guest');
    expect(next.phase).toBe('preparazione');
  });

  it('un Residuo non usato si consuma a fine turno (2.5)', () => {
    const unused = residue();
    const next = advanceTurnPhase(gameState({ hand: [unused] }, {}, { phase: 'fine' }), 'host');
    expect(allCards(next).map((c) => c.id)).not.toContain(unused.id);
  });

  it('in Preparazione il veleno fa danno e cala di 1, il ghiaccio si scioglie (4.2)', () => {
    const ice = card('ice', 'freeze', { expiresAt: 'preparazione' });
    const state = gameState(
      {},
      { hand: [ice], tokens: { shield: 0, poison: 2 } },
      { phase: 'fine' },
    );
    const { guest } = advanceTurnPhase(state, 'host').players;
    expect(guest.hp).toBe(18);
    expect(guest.tokens.poison).toBe(1);
    expect(guest.hand).toEqual([]);
  });

  it('il veleno ha un massimo di 3', () => {
    expect(applyPoison(gameState(), 'guest', 10).players.guest.tokens.poison).toBe(3);
  });

  it('vince chi ha ancora PS (1.3)', () => {
    expect(resolveVictory(gameState({}, { hp: 0 })).winner).toBe('host');
    expect(resolveVictory(gameState({ hp: 0 }, { hp: 0 })).winner).toBeNull();
  });
});

/** Mosse che la UI non offre, ma che il motore deve rifiutare da sé (es. arrivate da un client
 * via P2P). */
describe('mosse illecite', () => {
  it('la stessa carta non può pagare due volte', () => {
    const spell = spellCard('fire_bolt');
    const mana = card('fire');
    const state = gameState({ hand: [spell, mana] });
    expect(castSpell(state, 'host', spell.id, [mana.id, mana.id])).toBe(state);
  });

  it('la combinazione deve corrispondere alla carta della Fonte (2.3)', () => {
    const state = gameState(
      { hand: [card('fire'), card('air')] },
      {},
      {
        fonteElementale: [card('ice', 'advanced')],
      },
    );
    expect(combineElements(state, 'host', 0, 'fire', 'air')).toBe(state);
  });

  it('il Residuo richiede due elementi opposti (2.5)', () => {
    const state = gameState({ hand: [card('fire'), card('air')] });
    expect(combineResidue(state, 'host', 'fire', 'air')).toBe(state);
  });

  it('si combina solo in fase Azione (4.4)', () => {
    const state = gameState({ hand: [card('fire'), card('water')] }, {}, { phase: 'raccolta' });
    expect(combineResidue(state, 'host', 'fire', 'water')).toBe(state);
  });

  it('si raccoglie solo in fase Raccolta (4.3)', () => {
    const state = gameState({}, {}, { phase: 'azione' });
    expect(startCollect(state, 'host')).toBe(state);
  });
});
