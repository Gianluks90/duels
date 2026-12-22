import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { RevealDirective } from '../../directives/reveal.directive';
import { CardComponent } from '../card/card.component';
import {
  ADVANCED_RECIPES,
  ELEMENT_MANA,
  SUPERIOR_FORMULA,
  type AdvancedElement,
  type BaseElement,
  type Element,
} from '../../models/element.model';

/** I 10 elementi "carta" (stessa lista del regolamento 2.2–2.4): Residuo Arcano e mana accumulato
 * non sono veri elementi. */
const SHOWCASE_ELEMENTS: readonly Element[] = [
  'fire',
  'water',
  'air',
  'earth',
  'thunder',
  'ice',
  'lava',
  'poison',
  'light',
  'dark',
];

/** Opposti tra elementi base (regolamento 2.5: Fuoco+Acqua, Aria+Terra producono un Residuo). */
const OPPOSITE: Record<BaseElement, BaseElement> = {
  fire: 'water',
  water: 'fire',
  air: 'earth',
  earth: 'air',
};

type Tier = 'base' | 'advanced' | 'superior';

/**
 * Vetrina interattiva degli elementi per la landing: le carte vere dell'app (CardComponent, con
 * inclinazione e riflesso) come bottoni selezionabili, e sotto il dettaglio dell'elemento scelto —
 * valore in mana e, per avanzati e potenti, la ricetta mostrata con le stesse carte. Dati e
 * ricette vengono da models/element.model.ts, non duplicati qui.
 */
@Component({
  selector: 'app-element-showcase',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardComponent, TranslatePipe, RevealDirective],
  templateUrl: './element-showcase.component.html',
  styleUrl: './element-showcase.component.scss',
})
export class ElementShowcaseComponent {
  protected readonly i18n = inject(TranslationService);

  protected readonly elements = SHOWCASE_ELEMENTS;
  protected readonly selected = signal<Element>('fire');

  protected readonly tier = computed<Tier>(() => {
    const el = this.selected();
    if (el in ADVANCED_RECIPES) return 'advanced';
    return el === 'light' || el === 'dark' ? 'superior' : 'base';
  });

  protected readonly mana = computed(() => ELEMENT_MANA[this.selected()]);

  /** Ingredienti della ricetta; vuoto per gli elementi base (si pescano, non si combinano). */
  protected readonly recipe = computed<readonly BaseElement[]>(() => {
    const el = this.selected();
    if (this.tier() === 'advanced') return ADVANCED_RECIPES[el as AdvancedElement];
    return this.tier() === 'superior' ? SUPERIOR_FORMULA : [];
  });

  protected readonly note = computed(() => {
    const el = this.selected();
    switch (this.tier()) {
      case 'base':
        return this.i18n.t('landing.elements.note.base', {
          opposite: this.i18n.elementLabel(OPPOSITE[el as BaseElement]),
        });
      case 'advanced':
        return this.i18n.t(`landing.elements.note.${el}`);
      default:
        return this.i18n.t('landing.elements.note.superior');
    }
  });

  protected select(element: Element): void {
    this.selected.set(element);
  }
}
