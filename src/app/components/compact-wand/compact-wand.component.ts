import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  inject,
  input,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { Card } from '../../models/card.model';
import type { BaseElement } from '../../models/element.model';
import { PopInDirective } from '../../directives/pop-in.directive';
import { TrackWidthDirective } from '../../directives/track-width.directive';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { CardComponent } from '../card/card.component';

type SlotKey = 'tip' | 'body' | 'handle';

interface CompactWandSlot {
  key: SlotKey;
  labelKey: string;
  element: BaseElement | null;
  /** Solo la punta: porta la carta intera (bonus manico, mana speciale). */
  card: Card | null;
}

/** Gap tra le 3 etichette nella striscia — deve combaciare col `gap` di .compact-wand__strip. */
const STRIP_GAP = 4;
/** Larghezza usata prima che la striscia abbia una misura reale (primo render). */
const FALLBACK_WIDTH = 100;

/**
 * Bacchetta del layout compatto (mobile/tablet): tre etichette punta/asta/manico e le carte
 * incastonate/trattenute. Mobile: una finestra ritagliata con le carte (peek) sopra/sotto la
 * striscia di etichette; tablet: ogni sezione è una riga etichetta + carta. Giocatore e avversario
 * condividono il componente, specchiato per l'avversario (ordine manico-asta-punta, carte che
 * sporgono verso il centro, nessuna animazione).
 *
 * L'host è `display: contents`: striscia e finestra restano elementi flex diretti del cluster mano+bacchetta.
 */
@Component({
  selector: 'app-compact-wand',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, CardComponent, PopInDirective, TrackWidthDirective, TranslatePipe],
  styleUrl: './compact-wand.component.scss',
  host: {
    '[class.compact-wand--player]': "side() === 'player'",
    '[class.compact-wand--opponent]': "side() === 'opponent'",
    '[class.compact-wand--tablet]': 'tablet()',
  },
  template: `
    @if (tablet()) {
      <!-- Tablet: ogni sezione è divisa in riga — 20% etichetta, 80% carta col suo header — mai più
       grande del proprio contenitore (overlayCardWidth). -->
      <div class="compact-wand__strip" appTrackWidth #stripTablet="appTrackWidth">
        @for (slot of slots(); track slot.key) {
          <div class="compact-wand__slot compact-wand__slot--overlay">
            <span class="compact-wand__label">{{ slot.labelKey | translate }}</span>
            <div class="compact-wand__overlay-wrap">
              @if (slot.element; as element) {
                <app-card
                  class="compact-wand__overlay-card"
                  [appPopIn]="isPlayer() && rendered ? '' : null"
                  [element]="element"
                  [manaBonus]="slot.card?.manaBonus ?? 0"
                  [specialMana]="slot.card?.specialMana ?? null"
                  [size]="overlayCardWidth(stripTablet.width())"
                  [header]="true"
                  [headerAlign]="isPlayer() ? 'top' : 'bottom'"
                />
              }
              @if (isPlayer() && slot.key === 'tip' && tipVanishing(); as ghost) {
                <app-card
                  class="compact-wand__overlay-card compact-wand__overlay-card--vanishing"
                  [element]="ghost.element"
                  [manaBonus]="ghost.manaBonus ?? 0"
                  [specialMana]="ghost.specialMana ?? null"
                  [size]="overlayCardWidth(stripTablet.width())"
                  [header]="true"
                  aria-hidden="true"
                />
              }
            </div>
          </div>
        }
      </div>
    } @else {
      <!-- Mobile: le carte stanno in una finestra ritagliata (overflow: hidden) tra la striscia di
       etichette e il centro; header true, così la porzione visibile mostra icona+nome. -->
      @if (isPlayer()) {
        <ng-container [ngTemplateOutlet]="peekRow" />
      }
      <div class="compact-wand__strip" appTrackWidth #stripMobile="appTrackWidth">
        @for (slot of slots(); track slot.key) {
          <div class="compact-wand__slot">
            <span class="compact-wand__label">{{ slot.labelKey | translate }}</span>
          </div>
        }
      </div>
      @if (!isPlayer()) {
        <ng-container [ngTemplateOutlet]="peekRow" />
      }

      <ng-template #peekRow>
        <div class="compact-wand__peek">
          @for (slot of slots(); track slot.key) {
            <div class="compact-wand__peek-slot">
              @if (slot.element; as element) {
                <app-card
                  class="compact-wand__peek-card"
                  [appPopIn]="isPlayer() && rendered ? 'translateX(-50%)' : null"
                  [element]="element"
                  [manaBonus]="slot.card?.manaBonus ?? 0"
                  [specialMana]="slot.card?.specialMana ?? null"
                  [size]="slotWidth(stripMobile.width())"
                  [header]="true"
                  [headerAlign]="isPlayer() ? 'top' : 'bottom'"
                />
              }
              @if (isPlayer() && slot.key === 'tip' && tipVanishing(); as ghost) {
                <app-card
                  class="compact-wand__peek-card compact-wand__peek-card--vanishing"
                  [element]="ghost.element"
                  [manaBonus]="ghost.manaBonus ?? 0"
                  [specialMana]="ghost.specialMana ?? null"
                  [size]="slotWidth(stripMobile.width())"
                  [header]="true"
                  aria-hidden="true"
                />
              }
            </div>
          }
        </div>
      </ng-template>
    }
  `,
})
export class CompactWandComponent {
  readonly side = input.required<'player' | 'opponent'>();
  readonly tablet = input(false);
  readonly tip = input<Card | null>(null);
  readonly body = input<BaseElement | null>(null);
  readonly handle = input<BaseElement | null>(null);
  /** Carta appena uscita dalla punta, ancora mostrata durante la sua animazione di sparizione. */
  readonly tipVanishing = input<Card | null>(null);

  protected readonly isPlayer = computed(() => this.side() === 'player');

  /** false finché non c'è stato il primo render: le carte già presenti all'ingresso non si animano (vedi WandPanelsComponent). */
  protected rendered = false;

  constructor() {
    afterNextRender(() => (this.rendered = true));
  }

  protected readonly slots = computed<CompactWandSlot[]>(() => {
    const tip = this.tip();
    const slots: Record<SlotKey, CompactWandSlot> = {
      tip: {
        key: 'tip',
        labelKey: 'board.wand.tip',
        element: (tip?.element as BaseElement | undefined) ?? null,
        card: tip,
      },
      body: { key: 'body', labelKey: 'board.wand.body', element: this.body(), card: null },
      handle: { key: 'handle', labelKey: 'board.wand.handle', element: this.handle(), card: null },
    };
    // L'avversario è specchiato: manico all'estremità, punta adiacente alla mano.
    const order: SlotKey[] =
      this.side() === 'player' ? ['tip', 'body', 'handle'] : ['handle', 'body', 'tip'];
    return order.map((key) => slots[key]);
  });

  /** Mobile: larghezza della carta = un terzo della striscia, al netto dei 2 gap (la sua sezione). */
  protected slotWidth(trackWidth: number): number {
    if (trackWidth <= 0) return FALLBACK_WIDTH;
    return Math.max(1, Math.floor((trackWidth - 2 * STRIP_GAP) / 3));
  }

  /** Tablet: la striscia è una colonna; la carta prende l'80% della larghezza (il resto è dell'etichetta). */
  protected overlayCardWidth(trackWidth: number): number {
    if (trackWidth <= 0) return FALLBACK_WIDTH;
    return Math.max(1, Math.floor(trackWidth * 0.8));
  }
}
