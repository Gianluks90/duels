import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { WandPanelsComponent } from './wand-panels.component';
import { TranslationService } from '../../services/translation.service';
import { card } from '../../game/testing';

describe('WandPanelsComponent', () => {
  const animate = vi.fn();

  beforeEach(() => {
    animate.mockClear();
    // jsdom non implementa la Web Animations API.
    HTMLElement.prototype.animate = animate;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: TranslationService,
          useValue: {
            t: (k: string) => k,
            elementLabel: (e: string) => e,
            specialManaLabel: (e: string) => e,
          },
        },
      ],
    });
  });

  function setup() {
    const fixture = TestBed.createComponent(WandPanelsComponent);
    fixture.componentRef.setInput('side', 'player');
    fixture.componentRef.setInput('cardWidth', 168);
    fixture.componentRef.setInput('labelHeight', 128);
    fixture.componentRef.setInput('peekOverlap', 220);
    return fixture;
  }

  const peek = (root: HTMLElement) => root.querySelector('.wand-panels__peek') as HTMLElement;

  it('una carta che compare dopo il primo render cade nel suo slot, anche senza alcun segnale a impulso', async () => {
    const fixture = setup();
    fixture.componentRef.setInput('body', 'water');
    await fixture.whenStable();
    expect(animate).not.toHaveBeenCalled(); // già presente al caricamento

    fixture.componentRef.setInput('tip', card('fire'));
    await fixture.whenStable();
    fixture.componentRef.setInput('handle', 'earth');
    await fixture.whenStable();

    const peeks = [
      ...fixture.nativeElement.querySelectorAll('.wand-panels__peek'),
    ] as HTMLElement[];
    expect(peeks).toHaveLength(3);
    expect(peeks.every((el) => el.style.marginBottom === '-220px')).toBe(true);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[0][0][0]).toEqual({ transform: 'translateY(-220px)', opacity: 0 });
    expect(animate.mock.calls[0][0].at(-1)).toEqual({ transform: 'translateY(0)' });
  });

  it('l’avversario non anima gli ingressi', async () => {
    const fixture = setup();
    fixture.componentRef.setInput('side', 'opponent');
    await fixture.whenStable();
    fixture.componentRef.setInput('body', 'water');
    await fixture.whenStable();

    expect(animate).not.toHaveBeenCalled();
  });
});
