import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppHeaderComponent } from '../../components/app-header/app-header.component';
import { CardComponent } from '../../components/card/card.component';
import type { Element } from '../../models/element.model';

/** I 10 elementi "carta" del mazzo — Residuo Arcano e magie escluse di proposito (regolamento 2.1: non sono elementi veri, non hanno senso come decorazione "elemento" sullo sfondo). */
const BACKGROUND_ELEMENTS: readonly Element[] = [
  'fire',
  'water',
  'air',
  'earth',
  'thunder',
  'poison',
  'ice',
  'lava',
  'light',
  'dark',
];

interface BackgroundCard {
  element: Element;
  top: number;
  left: number;
  rotation: number;
  /** Ritardo prima del fade-in (ms), indipendente e casuale per ogni carta — non un ordine
   * sequenziale a indice: dà un effetto "materializzazione" organica invece che meccanico. */
  delay: number;
}

interface BackgroundPoint {
  top: number;
  left: number;
}

/** In punti percentuali (top/left condividono la stessa scala 0-100): sotto questa distanza le due
 * copie dello stesso elemento si leggono come "vicine" a colpo d'occhio invece che sparse. */
const MIN_SAME_ELEMENT_DISTANCE = 30;
/** Tentativi prima di arrendersi e accettare comunque il punto — pura decorazione, non serve una
 * garanzia matematica: con un solo vincolo (dalla prima copia) 30 tentativi bastano quasi sempre. */
const MAX_PLACEMENT_ATTEMPTS = 30;

function randomPoint(): BackgroundPoint {
  return { top: Math.random() * 100, left: Math.random() * 100 };
}

function distance(a: BackgroundPoint, b: BackgroundPoint): number {
  return Math.hypot(a.top - b.top, a.left - b.left);
}

/** Ripesca finché non è abbastanza lontano da `other` (la prima copia dello stesso elemento) — solo
 * questo vincolo, nessuno tra elementi diversi: evita le coppie identiche affiancate mantenendo
 * intatta la sensazione di casualità nel resto dello sfondo. */
function randomPointAwayFrom(other: BackgroundPoint): BackgroundPoint {
  for (let attempt = 0; attempt < MAX_PLACEMENT_ATTEMPTS; attempt++) {
    const point = randomPoint();
    if (distance(point, other) >= MIN_SAME_ELEMENT_DISTANCE) return point;
  }
  return randomPoint();
}

/**
 * Guscio comune di Home, Collezione, Obiettivi, Amici e Profilo: sono pannelli di una stessa
 * "pagina", non pagine separate. Lo sfondo di carte cadute e l'header vivono qui, una sola volta,
 * e le rotte figlie cambiano solo il contenuto del `router-outlet` — così navigando tra i pannelli
 * lo sfondo non viene ricreato (niente scomparsa né nuova animazione di caduta) e l'header non si
 * ridisegna. Le URL restano invariate (link diretti, tasto indietro, ?friend=).
 */
@Component({
  selector: 'app-hub',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, AppHeaderComponent, CardComponent],
  template: `
    <div class="hub__card-bg" aria-hidden="true">
      @for (card of backgroundCards; track $index) {
        <app-card
          class="hub__card-bg-item"
          [element]="card.element"
          [size]="160"
          [style.position]="'absolute'"
          [style.top.%]="card.top"
          [style.left.%]="card.left"
          [style.--card-transform]="'translate(-50%, -50%) rotate(' + card.rotation + 'deg)'"
          [style.animation-delay.ms]="card.delay"
        />
      }
    </div>
    <app-header />
    <router-outlet />
  `,
  styleUrl: './hub.component.scss',
  host: { style: 'display: flex; flex-direction: column; height: 100dvh; position: relative' },
})
export class HubComponent {
  /** 2 carte per ciascuno dei 10 elementi (20 totali) — con solo 10 restavano troppi vuoti visibili
   * sullo sfondo. La seconda copia di ogni elemento ripesca la posizione finché non è a
   * MIN_SAME_ELEMENT_DISTANCE dalla prima (randomPointAwayFrom) — solo questo vincolo, nessuno tra
   * elementi diversi: evita le due copie identiche affiancate senza irrigidire il resto dello
   * sparpagliamento. Rotazione/delay restano indipendenti e casuali per ogni carta, coppie incluse.
   * Generate una sola volta qui (field initializer, gira nel costruttore) e mai più ricalcolate: un
   * nuovo layout a ogni caricamento della pagina, ma stabile per tutta la sessione dell'hub
   * (niente "salti" a ogni change detection). Puramente decorative (hub.component.ts,
   * aria-hidden sul contenitore) — nessuna interazione, nessun tooltip. */
  protected readonly backgroundCards: readonly BackgroundCard[] = BACKGROUND_ELEMENTS.flatMap(
    (element) => {
      const first = randomPoint();
      const second = randomPointAwayFrom(first);
      return [first, second].map((point) => ({
        element,
        top: point.top,
        left: point.left,
        rotation: Math.random() * 50 - 25,
        delay: Math.random() * 1000,
      }));
    },
  );
}
