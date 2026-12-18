import { Directive, ElementRef, OnInit, inject, input } from '@angular/core';

/** Durata della caduta di una carta nel suo slot bacchetta — unica fonte di verità (niente @keyframes gemello in CSS). */
export const DROP_IN_DURATION_MS = 600;

/**
 * Fa "cadere" la carta nel suo slot quando viene creata mentre `appDropIn` è un numero (px di cui la
 * carta resta nascosta a riposo): parte sollevata di quella distanza — tutta in vista sopra il
 * cartellino — e scende dietro di esso fino alla posizione finale, che è già quella inline (margine).
 * L'animazione è solo un overlay su `transform`: il layout non cambia durante la caduta e il valore
 * finale non dipende da un segnale che torna falso dopo pochi ms. Parte da ngOnInit, prima del primo
 * paint, con `fill: backwards`: nessun fotogramma in cui la carta compare già a riposo. Si valuta una
 * volta sola, alla creazione.
 */
@Directive({ selector: '[appDropIn]' })
export class DropInDirective implements OnInit {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly appDropIn = input<number | null>(null);

  ngOnInit(): void {
    const distance = this.appDropIn();
    if (distance === null || typeof this.element.animate !== 'function') return;

    this.element.animate(
      [
        { transform: `translateY(${-distance}px)`, opacity: 0 },
        { transform: `translateY(${-distance}px)`, opacity: 1, offset: 0.15 },
        { transform: 'translateY(0)' },
      ],
      { duration: DROP_IN_DURATION_MS, easing: 'cubic-bezier(0.5, 0, 0.75, 1)', fill: 'backwards' },
    );
  }
}
