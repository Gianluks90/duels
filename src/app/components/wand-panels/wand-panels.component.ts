import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  inject,
  input,
} from '@angular/core';
import type { Card } from '../../models/card.model';
import type { BaseElement } from '../../models/element.model';
import { ELEMENT_OPPOSITES } from '../../models/wand.model';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { CardComponent } from '../card/card.component';
import { CardTooltipComponent } from '../card-tooltip/card-tooltip.component';
import { DropInDirective } from '../../directives/drop-in.directive';
import { TooltipDirective } from '../ui/tooltip/tooltip.directive';

type SlotKey = 'tip' | 'body' | 'handle';

interface WandSlot {
  key: SlotKey;
  labelKey: string;
  effect: string;
  /** Colore dell'elemento (bordo del cartellino) — null finché lo slot è vuoto. */
  color: string | null;
  element: BaseElement | null;
  /** Solo la punta: porta la carta intera (bonus manico, mana speciale). */
  card: Card | null;
}

/**
 * I tre pannelli bacchetta (punta/asta/manico) del layout desktop: ognuno è un cartellino con
 * l'effetto per esteso e, scivolata dietro, la carta vera in modalità header che ne fa sporgere solo
 * una striscia. Giocatore (in basso, ordine punta-asta-manico) e avversario (in alto, specchiato,
 * ordine manico-asta-punta, senza animazioni né tooltip) condividono lo stesso componente.
 */
@Component({
  selector: 'app-wand-panels',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    CardComponent,
    CardTooltipComponent,
    DropInDirective,
    TooltipDirective,
    TranslatePipe,
  ],
  styleUrl: './wand-panels.component.scss',
  host: {
    '[class.wand-panels--player]': "side() === 'player'",
    '[class.wand-panels--opponent]': "side() === 'opponent'",
    '[style.--wand-card-width.px]': 'cardWidth()',
    '[style.--wand-label-height.px]': 'labelHeight()',
  },
  template: `
    <div class="wand-panels__title" [class.wand-panels__title--opponent]="!isPlayer()">
      {{ 'board.wand.title' | translate }}
    </div>

    @for (slot of slots(); track slot.key) {
      <div class="wand-panels__panel">
        @if (isPlayer()) {
          <ng-container [ngTemplateOutlet]="peek" [ngTemplateOutletContext]="{ $implicit: slot }" />
        }
        <div
          class="wand-panels__card"
          [class.wand-panels__card--player]="isPlayer()"
          [class.wand-panels__card--opponent]="!isPlayer()"
          [style.--el-color]="slot.color"
        >
          @if (isPlayer()) {
            <span class="wand-panels__label">{{ slot.labelKey | translate }}</span>
            <hr class="wand-panels__hr" />
            <p class="wand-panels__effect">{{ slot.effect }}</p>
          } @else {
            <p class="wand-panels__effect">{{ slot.effect }}</p>
            <hr class="wand-panels__hr" />
            <span class="wand-panels__label">{{ slot.labelKey | translate }}</span>
          }
        </div>
        @if (!isPlayer()) {
          <ng-container [ngTemplateOutlet]="peek" [ngTemplateOutletContext]="{ $implicit: slot }" />
        }
      </div>
    }

    <ng-template #peek let-slot>
      @if (slot.element; as element) {
        <ng-template #tipTooltip>
          <app-card-tooltip [card]="slot.card!" [ignoreRevealed]="true" />
        </ng-template>
        <app-card
          class="wand-panels__peek"
          [class.wand-panels__peek--gold]="slot.key === 'tip' && tipHighlight() === 'gold'"
          [class.wand-panels__peek--blue]="slot.key === 'tip' && tipHighlight() === 'blue'"
          [element]="element"
          [manaBonus]="slot.card?.manaBonus ?? 0"
          [specialMana]="slot.card?.specialMana ?? null"
          [size]="cardWidth()"
          [header]="true"
          [headerAlign]="isPlayer() ? 'top' : 'bottom'"
          [appTooltip]="isPlayer() && slot.card?.specialMana ? tipTooltip : null"
          tooltipPosition="top"
          [style.margin-top.px]="isPlayer() ? null : -peekOverlap()"
          [style.margin-bottom.px]="isPlayer() ? -peekOverlap() : null"
          [appDropIn]="isPlayer() && rendered ? peekOverlap() : null"
        />
      }
      @if (isPlayer() && slot.key === 'tip' && tipVanishing(); as ghost) {
        <!-- Carta appena uscita dalla punta (consumata, spesa in una combinazione o come mana per un
         incantesimo) — stessa animazione di sparizione delle carte in mano, invece di un salto secco. -->
        <app-card
          class="wand-panels__peek wand-panels__peek--vanishing"
          [element]="ghost.element"
          [manaBonus]="ghost.manaBonus ?? 0"
          [specialMana]="ghost.specialMana ?? null"
          [size]="cardWidth()"
          [header]="true"
          [style.margin-bottom.px]="-peekOverlap()"
          aria-hidden="true"
        />
      }
    </ng-template>
  `,
})
export class WandPanelsComponent {
  private readonly i18n = inject(TranslationService);

  readonly side = input.required<'player' | 'opponent'>();
  readonly tip = input<Card | null>(null);
  readonly body = input<BaseElement | null>(null);
  readonly handle = input<BaseElement | null>(null);
  /** Carta appena uscita dalla punta, ancora mostrata durante la sua animazione di sparizione. */
  readonly tipVanishing = input<Card | null>(null);
  /** Evidenziazione combo (hover su un elemento della Fonte) della carta in punta. */
  readonly tipHighlight = input<'gold' | 'blue' | null>(null);
  readonly cardWidth = input.required<number>();
  readonly labelHeight = input.required<number>();
  /** Quanto la carta "peek" resta nascosta dietro il cartellino. */
  readonly peekOverlap = input.required<number>();

  /**
   * false finché non c'è stato il primo render: le carte già presenti all'ingresso in partita non si
   * animano, quelle che compaiono dopo sì (vedi DropInDirective). Deriva dal solo cambio di stato che
   * il componente riceve, senza un segnale a impulso: un impulso di pochi ms sparisce se il render
   * della board lo supera, e l'animazione saltava a seconda del tempo di render.
   */
  protected rendered = false;

  constructor() {
    afterNextRender(() => (this.rendered = true));
  }

  protected readonly isPlayer = computed(() => this.side() === 'player');

  protected readonly slots = computed<WandSlot[]>(() => {
    const tip = this.tip();
    const body = this.body();
    const handle = this.handle();
    const color = (el: BaseElement | null) => (el ? `var(--el-${el})` : null);
    const tipElement = (tip?.element as BaseElement | undefined) ?? null;
    const slots: Record<SlotKey, WandSlot> = {
      tip: {
        key: 'tip',
        labelKey: 'board.wand.tip',
        effect: this.i18n.t('board.wand.tipEffect'),
        color: color(tipElement),
        element: tipElement,
        card: tip,
      },
      body: {
        key: 'body',
        labelKey: 'board.wand.body',
        effect: body
          ? this.i18n.t('board.wand.bodyEffect', {
              element: this.i18n.elementLabel(body),
              opposite: this.i18n.elementLabel(ELEMENT_OPPOSITES[body]),
            })
          : this.i18n.t('board.wand.bodyEffectEmpty'),
        color: color(body),
        element: body,
        card: null,
      },
      handle: {
        key: 'handle',
        labelKey: 'board.wand.handle',
        effect: handle
          ? this.i18n.t('board.wand.handleEffect', { element: this.i18n.elementLabel(handle) })
          : this.i18n.t('board.wand.handleEffectEmpty'),
        color: color(handle),
        element: handle,
        card: null,
      },
    };
    // L'avversario è specchiato: la bacchetta sta a sinistra, quindi il manico è all'estremità
    // sinistra e la punta resta adiacente alla mano.
    const order: SlotKey[] =
      this.side() === 'player' ? ['tip', 'body', 'handle'] : ['handle', 'body', 'tip'];
    return order.map((key) => slots[key]);
  });
}
