import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { REVEALED_ICON, specialManaIconPath, type Card } from '../../models/card.model';
import { SPELL_CATALOG } from '../../data/spells';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';

/** Quale blocco "principale" descrive la carta: un tier speciale o il suo mana speciale, mai più d'uno. */
type PrimaryTip = 'spell' | 'mana' | 'freeze' | 'special';

/** true se la carta ha almeno un tooltip ricco da mostrare (tier speciale, mana speciale o Occhio). */
export function hasCardTooltip(card: Card): boolean {
  return (
    card.tier === 'spell' ||
    card.tier === 'mana' ||
    card.tier === 'freeze' ||
    !!card.specialMana ||
    !!card.revealedToOpponent
  );
}

/**
 * Contenuto del tooltip ricco di una carta (incantesimo, mana accumulato, Congelamento, mana
 * speciale, Occhio) — unica definizione per mano propria/avversaria, Raccolta e bacchetta, desktop e
 * compact. Un tier è sempre uno solo e `specialMana` esiste solo su 'base', mentre
 * `revealedToOpponent` (5.x) può affiancarsi a qualunque altro: in quel caso i due blocchi si
 * mostrano in colonna (.rich-tooltip__multi).
 */
@Component({
  selector: 'app-card-tooltip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, TranslatePipe],
  styleUrl: './card-tooltip.component.scss',
  template: `
    <ng-template #spellTip>
      <div class="rich-tooltip__spell-header">{{ 'card.spell.category' | translate }}</div>
      <strong>{{ spellName() }}</strong>
      <hr class="rich-tooltip__rule" />
      <p class="rich-tooltip__effect" [innerHTML]="spellEffect()"></p>
      @if (spellFlavor(); as flavor) {
        <p class="rich-tooltip__flavor">
          <em>{{ flavor }}</em>
        </p>
      }
    </ng-template>

    <ng-template #specialManaTip>
      @let special = card().specialMana;
      @if (special) {
        <div class="rich-tooltip__header">
          <strong>{{ i18n.specialManaLabel(special) }}</strong>
          <span
            class="rich-tooltip__special-icon"
            [class.rich-tooltip__special-icon--prismatic]="special === 'prismatic'"
            [class.rich-tooltip__special-icon--vital]="special === 'vital'"
            [class.rich-tooltip__special-icon--chaotic]="special === 'chaotic'"
            [style.--special-mana-icon]="'url(' + specialManaIconPath(special) + ')'"
            aria-hidden="true"
          ></span>
        </div>
        <hr class="rich-tooltip__rule" />
        <p class="rich-tooltip__effect">{{ i18n.t('card.specialManaEffect.' + special) }}</p>
      }
    </ng-template>

    <ng-template #manaTokenTip>
      <strong>{{ 'card.manaToken.title' | translate }}</strong>
      <hr class="rich-tooltip__rule" />
      <p class="rich-tooltip__effect">{{ 'card.manaToken.effect' | translate }}</p>
    </ng-template>

    <!-- [innerHTML] perché card.freeze.effect porta un <em> incorporato (vedi i18n). -->
    <ng-template #freezeTip>
      <strong>{{ 'card.freeze.title' | translate }}</strong>
      <hr class="rich-tooltip__rule" />
      <p class="rich-tooltip__effect" [innerHTML]="'card.freeze.effect' | translate"></p>
    </ng-template>

    <ng-template #revealedTip>
      <div class="rich-tooltip__header">
        <strong>{{ 'card.revealed.title' | translate }}</strong>
        <span
          class="rich-tooltip__special-icon rich-tooltip__special-icon--revealed"
          [style.--special-mana-icon]="revealedIconUrl"
          aria-hidden="true"
        ></span>
      </div>
      <hr class="rich-tooltip__rule" />
      <p class="rich-tooltip__effect">{{ 'card.revealed.effect' | translate }}</p>
    </ng-template>

    <ng-template #primaryTip>
      @switch (primary()) {
        @case ('spell') {
          <ng-container [ngTemplateOutlet]="spellTip" />
        }
        @case ('mana') {
          <ng-container [ngTemplateOutlet]="manaTokenTip" />
        }
        @case ('freeze') {
          <ng-container [ngTemplateOutlet]="freezeTip" />
        }
        @case ('special') {
          <ng-container [ngTemplateOutlet]="specialManaTip" />
        }
      }
    </ng-template>

    @if (primary() && showRevealed()) {
      <div class="rich-tooltip__multi">
        <div class="rich-tooltip__multi-item">
          <ng-container [ngTemplateOutlet]="primaryTip" />
        </div>
        <div class="rich-tooltip__multi-item">
          <ng-container [ngTemplateOutlet]="revealedTip" />
        </div>
      </div>
    } @else if (primary()) {
      <ng-container [ngTemplateOutlet]="primaryTip" />
    } @else if (showRevealed()) {
      <ng-container [ngTemplateOutlet]="revealedTip" />
    }
  `,
})
export class CardTooltipComponent {
  protected readonly i18n = inject(TranslationService);

  readonly card = input.required<Card>();
  /** true per ometterne il blocco Occhio anche se la carta è rivelata (es. carta in punta bacchetta). */
  readonly ignoreRevealed = input(false);

  protected readonly specialManaIconPath = specialManaIconPath;
  /** CSS mask-image richiede il valore completo `url(...)`, stessa ragione di CardComponent.revealedIconUrl. */
  protected readonly revealedIconUrl = `url(${REVEALED_ICON})`;

  protected readonly primary = computed<PrimaryTip | null>(() => {
    const card = this.card();
    if (card.tier === 'spell') return 'spell';
    if (card.tier === 'mana') return 'mana';
    if (card.tier === 'freeze') return 'freeze';
    return card.specialMana ? 'special' : null;
  });
  protected readonly showRevealed = computed(
    () => !!this.card().revealedToOpponent && !this.ignoreRevealed(),
  );

  protected readonly spellName = computed(() => {
    const id = this.card().spellId;
    return id ? this.i18n.t(`spells.${id}.name`) : '';
  });

  /** null se il dizionario non ha una voce flavorText per questo incantesimo (t() ricade sulla chiave grezza). */
  protected readonly spellFlavor = computed(() => {
    const id = this.card().spellId;
    if (!id) return null;
    const key = `spells.${id}.flavorText`;
    const text = this.i18n.t(key);
    return text === key ? null : text;
  });

  /** Stesse chiavi i18n del grimorio, per restare coerente col testo mostrato lì. */
  protected readonly spellEffect = computed(() => {
    const spell = SPELL_CATALOG.find((s) => s.id === this.card().spellId);
    if (!spell) return '';
    return spell.effects
      .map((e) => {
        const amount = e.amount ?? 1;
        const element = spell.element ? this.i18n.elementLabel(spell.element) : '';
        switch (e.type) {
          case 'damage':
            return spell.element
              ? this.i18n.t('grimoire.effects.damageElement', { amount, element })
              : this.i18n.t('grimoire.effects.damage', { amount });
          case 'damage_ignore_shields':
            return this.i18n.t('grimoire.effects.damageIgnoreShields', { amount });
          case 'damage_self':
            return spell.element
              ? this.i18n.t('grimoire.effects.damageSelfElement', { amount, element })
              : this.i18n.t('grimoire.effects.damageSelf', { amount });
          case 'damage_halve_opponent':
            return this.i18n.t('grimoire.effects.damageHalveOpponent');
          case 'damage_from_fonte':
            return this.i18n.t('grimoire.effects.damageFromFonte');
          case 'heal':
            return this.i18n.t('grimoire.effects.heal', { amount });
          case 'shield_add':
            return this.i18n.t('grimoire.effects.shieldAdd', { amount });
          case 'shield_remove_opponent':
            return e.amount !== undefined
              ? this.i18n.t('grimoire.effects.shieldRemoveOpponent', { amount: e.amount })
              : this.i18n.t('grimoire.effects.shieldRemoveOpponentAll');
          case 'poison_add':
            return this.i18n.t('grimoire.effects.poisonAdd', { amount });
          case 'ice_add':
            return this.i18n.t('grimoire.effects.iceAdd', { amount });
          case 'poison_clear_self':
            return this.i18n.t('grimoire.effects.poisonClearSelf');
          case 'ice_clear_self':
            return this.i18n.t('grimoire.effects.iceClearSelf');
          case 'opponent_discard_random':
            return this.i18n.t('grimoire.effects.opponentDiscardRandom', { amount });
          case 'opponent_discard_hand':
            return this.i18n.t('grimoire.effects.opponentDiscardHand');
          case 'reveal_opponent_hand':
            if (e.cardTierFilter === 'spell') {
              return e.amount !== undefined
                ? this.i18n.t('grimoire.effects.revealOpponentHandRandomSpell', {
                    amount: e.amount,
                  })
                : this.i18n.t('grimoire.effects.revealOpponentHandSpell');
            }
            return e.amount !== undefined
              ? this.i18n.t('grimoire.effects.revealOpponentHandRandom', { amount: e.amount })
              : this.i18n.t('grimoire.effects.revealOpponentHand');
          case 'fonte_reset':
            return this.i18n.t('grimoire.effects.fonteReset');
          case 'boost_card_mana':
            return this.i18n.t('grimoire.effects.boostCardMana', { amount });
          case 'consume_discards':
            return e.consumableCardTiers?.includes('spell')
              ? this.i18n.t('grimoire.effects.consumeDiscardsExtended', { amount })
              : this.i18n.t('grimoire.effects.consumeDiscards', { amount });
          default:
            return e.type;
        }
      })
      .join(' ');
  });
}
