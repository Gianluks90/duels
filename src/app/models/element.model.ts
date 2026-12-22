export type BaseElement = 'fire' | 'water' | 'air' | 'earth';
export type AdvancedElement = 'thunder' | 'poison' | 'ice' | 'lava';
export type SuperiorElement = 'light' | 'dark';
/** 'residium' (Residuo Arcano, 2.5) e 'mana' (mana accumulato in Raccolta, non un vero elemento — carta tier 'mana', mai spendibile in una combinazione) sono pseudo-elementi: servono solo perché Card.element richiede comunque un Element valido per arte/icona/valore mana. */
export type Element = BaseElement | AdvancedElement | SuperiorElement | 'residium' | 'mana';

/** I veri elementi collezionabili (Collezione/Achievements) — tutto `Element` tranne 'mana' (un
 * pseudo-elemento, mai una vera carta da collezionare, v. sopra). Deve combaciare con
 * `COLLECTIBLE_ELEMENT_IDS` in data/elements.ts (11 id) — definito qui, non lì, perché
 * `ObjectiveMetric` (models/objective.model.ts) ne ha bisogno per generare `element_<id>` via tipo
 * literal template, e i modelli non dipendono da data/*.ts altrove nel progetto. */
export type CollectibleElement = Exclude<Element, 'mana'>;

export const ADVANCED_RECIPES: Record<AdvancedElement, [BaseElement, BaseElement]> = {
  thunder: ['fire', 'air'],
  poison: ['water', 'earth'],
  ice: ['water', 'air'],
  lava: ['fire', 'earth'],
};

export const SUPERIOR_FORMULA: BaseElement[] = ['fire', 'water', 'air', 'earth'];

/** Mana value of each element — base elements are worth 1, advanced 2, superior (Luce/Tenebra) 3,
 * Residuo Arcano 0 (regolamento v2, 2.2/2.3/2.4/2.5); mana accumulato (Raccolta) vale 1, come una
 * base, ma non è spendibile in nessuna combinazione (nessun helper di combinazione riconosce tier
 * 'mana'). Luce/Tenebra un gradino sopra gli avanzati, non allo stesso livello: servono 4 basi da
 * combinare (2.4) contro le 2 di un avanzato (2.3), quindi sono più rare/costose da ottenere. */
export const ELEMENT_MANA: Record<Element, number> = {
  fire: 1,
  water: 1,
  air: 1,
  earth: 1,
  thunder: 2,
  poison: 2,
  ice: 2,
  lava: 2,
  light: 3,
  dark: 3,
  residium: 0,
  mana: 1,
};

export function elementImagePath(element: Element): string {
  return `/cards/${element}.webp`;
}

const ELEMENT_ICONS: Record<Element, string> = {
  fire: '/icons/lucide/flame.svg',
  water: '/icons/lucide/droplet.svg',
  air: '/icons/lucide/wind.svg',
  earth: '/icons/lucide/leaf.svg',
  thunder: '/icons/lucide/zap.svg',
  ice: '/icons/lucide/snowflake.svg',
  poison: '/icons/lucide/skull.svg',
  lava: '/icons/lucide/volcano.svg',
  light: '/icons/lucide/sun.svg',
  dark: '/icons/lucide/moon.svg',
  residium: '/icons/lucide/stone.svg',
  mana: '/icons/lucide/sparkles.svg',
};

export function elementIconPath(element: Element): string {
  return ELEMENT_ICONS[element];
}
