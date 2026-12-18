import { DestroyRef, Directive, ElementRef, afterNextRender, inject, signal } from '@angular/core';

/**
 * Espone la larghezza (px) dell'elemento su cui è applicata come signal, sempre aggiornata.
 * Uso: `<div appTrackWidth #track="appTrackWidth">` e poi `track.width()` nel template. Serve a
 * ventagli/strisce (mano, bacchetta) la cui disposizione dipende dalla larghezza reale del contenitore.
 */
@Directive({
  selector: '[appTrackWidth]',
  exportAs: 'appTrackWidth',
})
export class TrackWidthDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  private readonly widthSignal = signal(0);
  readonly width = this.widthSignal.asReadonly();

  constructor() {
    afterNextRender(() => {
      this.widthSignal.set(this.element.clientWidth);
      const observer = new ResizeObserver(([entry]) =>
        this.widthSignal.set(entry.contentRect.width),
      );
      observer.observe(this.element);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
