import { Directive, ElementRef, OnDestroy, OnInit, inject, output } from '@angular/core';

/**
 * Rivela l'elemento quando entra nel viewport: aggiunge (una volta sola) la classe `is-revealed`,
 * a cui gli stili agganciano la transizione d'ingresso — senza di essa l'elemento resta nascosto
 * (`.reveal`, v. styles.scss). Emette anche `intersecting` a ogni cambio di visibilità, per chi
 * deve reagire all'uscita dal viewport (es. mostrare l'header quando l'hero è scrollato via).
 * Se IntersectionObserver non esiste rivela subito: meglio mostrare tutto che nascondere per sempre.
 */
@Directive({
  selector: '[appReveal]',
  host: { class: 'reveal' },
})
export class RevealDirective implements OnInit, OnDestroy {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private observer: IntersectionObserver | null = null;

  readonly intersecting = output<boolean>();

  ngOnInit(): void {
    if (typeof IntersectionObserver === 'undefined') {
      this.el.classList.add('is-revealed');
      return;
    }
    this.observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) this.el.classList.add('is-revealed');
        this.intersecting.emit(entry.isIntersecting);
      },
      { threshold: 0.15 },
    );
    this.observer.observe(this.el);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
