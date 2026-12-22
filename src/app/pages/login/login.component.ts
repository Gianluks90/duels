import { NgTemplateOutlet } from '@angular/common';
import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { ElementShowcaseComponent } from '../../components/element-showcase/element-showcase.component';
import { RevealDirective } from '../../directives/reveal.directive';
import { PhaseTrackerComponent } from '../../components/phase-tracker/phase-tracker.component';
import { TURN_PHASES, type TurnPhase } from '../../models/turn-phase.model';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../../models/language.model';

interface LandingFeature {
  key: 'duel' | 'wand' | 'spells' | 'special' | 'collection' | 'friends';
  icon: string;
}

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    ElementShowcaseComponent,
    PhaseTrackerComponent,
    RevealDirective,
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly i18n = inject(TranslationService);

  protected readonly languages = SUPPORTED_LANGUAGES;
  protected readonly language = this.i18n.language;
  /** Fase mostrata nel tracker del turno: scorre da sola in ciclo, come in una partita. */
  protected readonly phase = signal<TurnPhase>('preparazione');
  protected readonly features: readonly LandingFeature[] = [
    { key: 'duel', icon: '/icons/lucide/shield.svg' },
    { key: 'wand', icon: '/icons/lucide/wand-sparkles.svg' },
    { key: 'spells', icon: '/icons/lucide/book-open.svg' },
    { key: 'special', icon: '/icons/lucide/gem.svg' },
    { key: 'collection', icon: '/icons/lucide/star.svg' },
    { key: 'friends', icon: '/icons/lucide/users.svg' },
  ];

  /** true finché l'hero (nome + login a tutto schermo) è in vista: l'header compatto compare
   * solo dopo, scorrendo. */
  protected readonly heroVisible = signal(true);

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    const phases: readonly TurnPhase[] = TURN_PHASES.filter((p) => p !== 'attesa');
    const timer = setInterval(
      () => this.phase.update((p) => phases[(phases.indexOf(p) + 1) % phases.length]),
      2500,
    );
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected setLanguage(language: LanguageCode): void {
    void this.i18n.setLanguage(language);
  }

  protected async signIn(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.auth.signInWithGoogle();
      await this.router.navigate(['/home']);
    } catch {
      this.error.set(this.i18n.t('login.error'));
      this.loading.set(false);
    }
  }
}
