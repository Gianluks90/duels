import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { Card } from '../../models/card.model';
import type { CardBackSkin } from '../../models/player.model';
import { TranslationService } from '../../services/translation.service';
import { DeckComponent } from '../deck/deck.component';
import { TooltipDirective, type TooltipPosition } from '../ui/tooltip/tooltip.directive';

/**
 * Un mazzo o una pila di scarti cliccabile (apre la dialog della pila). Unica definizione per i
 * mazzi/scarti personali, dell'avversario e comuni, nel layout normale e nel compact.
 * - variant 'hand': riquadro della mano — etichetta/conteggio dentro il riquadro vuoto e tooltip col conteggio;
 * - variant 'fonte': riga della Fonte Arcana — etichetta e conteggio sotto la carta, nessun tooltip.
 */
@Component({
  selector: 'app-pile-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DeckComponent, TooltipDirective],
  styleUrl: './pile-button.component.scss',
  template: `
    <button type="button" class="pile-button" (click)="activate.emit()">
      <app-deck
        [size]="size()"
        [count]="count()"
        [cardBack]="cardBack()"
        [mirrored]="mirrored()"
        [faceUp]="isDiscard()"
        [messy]="isDiscard()"
        [topElement]="top()?.element ?? null"
        [topManaBonus]="top()?.manaBonus ?? 0"
        [topSpecialMana]="top()?.specialMana ?? null"
        [topFreeze]="top()?.tier === 'freeze'"
        [topRevealedToOpponent]="top()?.revealedToOpponent ?? false"
        [showLabel]="variant() === 'fonte'"
        [showCount]="variant() === 'fonte'"
        [label]="label()"
        [emptyPlaceholder]="variant() === 'fonte' ? 'boxed' : 'boxed-text'"
        [appTooltip]="tooltip()"
        [tooltipPosition]="tooltipPosition()"
      />
    </button>
  `,
})
export class PileButtonComponent {
  private readonly i18n = inject(TranslationService);

  readonly kind = input.required<'deck' | 'discard'>();
  readonly variant = input<'hand' | 'fonte'>('hand');
  readonly size = input.required<number>();
  readonly count = input.required<number>();
  /** Carta in cima: mostrata a faccia in su solo per gli scarti. */
  readonly top = input<Card | null>(null);
  readonly cardBack = input<CardBackSkin>('dark');
  readonly mirrored = input(false);
  readonly tooltipPosition = input<TooltipPosition>('top');

  readonly activate = output<void>();

  protected readonly isDiscard = computed(() => this.kind() === 'discard');
  protected readonly label = computed(() =>
    this.i18n.t(this.isDiscard() ? 'board.fonte.scarti' : 'board.fonte.mazzo'),
  );
  protected readonly tooltip = computed(() =>
    this.variant() === 'hand'
      ? this.i18n.t(this.isDiscard() ? 'board.deckDiscarded' : 'board.deckRemaining', {
          count: this.count(),
        })
      : null,
  );
}
