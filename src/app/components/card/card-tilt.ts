/** Inclinazione e riflesso di una carta al passaggio del mouse, senza toccare la sua posizione. */
const MAX_DEG = 12;
/** Sotto questa larghezza (px) la carta è un'icona: inclinarla non si leggerebbe. */
const MIN_WIDTH = 60;

export class CardTilt {
  private animation: Animation | null = null;

  constructor(private readonly host: HTMLElement) {}

  move(event: PointerEvent): void {
    const { offsetWidth: width } = this.host;
    if (event.pointerType === 'touch' || width < MIN_WIDTH || !this.canAnimate()) return;
    const rect = this.host.getBoundingClientRect();
    const x = clamp((event.clientX - rect.left) / rect.width);
    const y = clamp((event.clientY - rect.top) / rect.height);
    // Il lato sotto il puntatore "affonda", come premendo una carta vera.
    this.animate((0.5 - y) * 2 * MAX_DEG, (x - 0.5) * 2 * MAX_DEG, 90);
    this.host.style.setProperty('--glint', `${(x * 0.7 + y * 0.3) * 100}%`);
    this.host.classList.add('card--tilting');
  }

  /** La carta torna in piano; il riflesso sfuma dall'ultima posizione. */
  reset(): void {
    this.host.classList.remove('card--tilting');
    if (this.animation) this.animate(0, 0, 400);
  }

  /** `composite: 'add'` somma l'inclinazione al transform già presente (es. il ventaglio della mano). */
  private animate(rotateX: number, rotateY: number, duration: number): void {
    const from = this.animation ? getComputedStyle(this.host).getPropertyValue('--tilt') : '';
    const [fromX = 0, fromY = 0] = from.split(' ').map(Number);
    const frame = (rx: number, ry: number) => ({
      transform: `perspective(700px) rotateX(${rx}deg) rotateY(${ry}deg)`,
    });
    this.animation?.cancel();
    this.animation = this.host.animate([frame(fromX || 0, fromY || 0), frame(rotateX, rotateY)], {
      duration,
      easing: 'ease-out',
      fill: 'forwards',
      composite: 'add',
    });
    this.host.style.setProperty('--tilt', `${rotateX} ${rotateY}`);
  }

  private canAnimate(): boolean {
    return (
      typeof this.host.animate === 'function' &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
  }
}

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
