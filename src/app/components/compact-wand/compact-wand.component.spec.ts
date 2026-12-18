import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CompactWandComponent } from './compact-wand.component';
import { TranslationService } from '../../services/translation.service';
import { card } from '../../game/testing';

describe('CompactWandComponent', () => {
  const animate = vi.fn();

  beforeEach(() => {
    animate.mockClear();
    HTMLElement.prototype.animate = animate; // jsdom non implementa la Web Animations API
    TestBed.configureTestingModule({
      providers: [
        {
          provide: TranslationService,
          useValue: { t: (k: string) => k, elementLabel: (e: string) => e },
        },
      ],
    });
  });

  function setup(side: 'player' | 'opponent', tablet: boolean) {
    const fixture = TestBed.createComponent(CompactWandComponent);
    fixture.componentRef.setInput('side', side);
    fixture.componentRef.setInput('tablet', tablet);
    return fixture;
  }

  const labels = (root: HTMLElement) =>
    [...root.querySelectorAll('.compact-wand__label')].map((el) => el.textContent?.trim());

  it('giocatore: etichette punta, asta, manico; l’avversario le ha specchiate', async () => {
    const player = setup('player', false);
    await player.whenStable();
    expect(labels(player.nativeElement)).toEqual([
      'board.wand.tip',
      'board.wand.body',
      'board.wand.handle',
    ]);

    const opponent = setup('opponent', false);
    await opponent.whenStable();
    expect(labels(opponent.nativeElement)).toEqual([
      'board.wand.handle',
      'board.wand.body',
      'board.wand.tip',
    ]);
  });

  it('mobile: la finestra delle carte sta sopra la striscia per il giocatore, sotto per l’avversario', async () => {
    const order = async (side: 'player' | 'opponent') => {
      const f = setup(side, false);
      await f.whenStable();
      return [...f.nativeElement.children].map((el) => (el as HTMLElement).className);
    };
    expect(await order('player')).toEqual(['compact-wand__peek', 'compact-wand__strip']);
    expect(await order('opponent')).toEqual(['compact-wand__strip', 'compact-wand__peek']);
  });

  it('una carta che compare dopo il primo render si anima (solo il giocatore), una già presente no', async () => {
    const fixture = setup('player', false);
    fixture.componentRef.setInput('body', 'water');
    await fixture.whenStable();
    expect(animate).not.toHaveBeenCalled();

    fixture.componentRef.setInput('tip', card('fire'));
    await fixture.whenStable();
    expect(animate).toHaveBeenCalledTimes(1);

    const opponent = setup('opponent', false);
    await opponent.whenStable();
    opponent.componentRef.setInput('tip', card('fire'));
    await opponent.whenStable();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('tablet: una sola striscia con le carte nelle sezioni', async () => {
    const fixture = setup('player', true);
    fixture.componentRef.setInput('body', 'water');
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.compact-wand__peek')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.compact-wand__overlay-card')).toHaveLength(1);
  });
});
