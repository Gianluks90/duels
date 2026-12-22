import { Component, ChangeDetectionStrategy, input, output, computed } from '@angular/core';

@Component({
  selector: 'app-icon-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './icon-button.component.html',
  styleUrl: './icon-button.component.scss',
})
export class IconButtonComponent {
  /** Path to the icon (e.g. `/icons/lucide/book-open.svg`); masked and tinted gold. */
  icon = input.required<string>();
  ariaLabel = input.required<string>();
  size = input(44);
  disabled = input(false);

  iconClick = output<void>();

  protected readonly iconUrl = computed(() => `url('${this.icon()}')`);
}
