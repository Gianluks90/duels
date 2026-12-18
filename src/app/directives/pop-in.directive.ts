import { Directive, ElementRef, OnInit, inject, input } from '@angular/core';

/** Durata dell'ingresso "pop" di una carta nella striscia bacchetta compatta. */
export const POP_IN_DURATION_MS = 400;

/**
 * Fa comparire la carta con un lieve scale-in + dissolvenza quando viene creata mentre `appPopIn` non
 * è null. Il valore è la `transform` di base dell'elemento (es. 'translateX(-50%)' se la carta è
 * centrata così, '' altrimenti), così l'animazione la compone invece di sovrascriverla. Overlay su
 * Web Animations, valutato una sola volta alla creazione: non dipende da un segnale a impulso che
 * potrebbe tornare falso prima del render (vedi DropInDirective).
 */
@Directive({ selector: '[appPopIn]' })
export class PopInDirective implements OnInit {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly appPopIn = input<string | null>(null);

  ngOnInit(): void {
    const base = this.appPopIn();
    if (base === null || typeof this.element.animate !== 'function') return;

    const at = (scale: number) => `${base} scale(${scale})`.trim();
    this.element.animate(
      [
        { opacity: 0, transform: at(0.7) },
        { opacity: 1, transform: at(1) },
      ],
      { duration: POP_IN_DURATION_MS, easing: 'ease', fill: 'backwards' },
    );
  }
}
