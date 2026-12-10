import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideChevronDown, lucideGlobe } from '@ng-icons/lucide';

import { Language, LanguageService } from '../language.service';

@Component({
  selector: 'app-language-menu',
  imports: [NgIcon],
  providers: [provideIcons({ lucideCheck, lucideChevronDown, lucideGlobe })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './language-menu.html',
  styleUrl: './language-menu.scss',
})
export class LanguageMenu {
  readonly locale = inject(LanguageService);
  readonly open = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  toggle(): void {
    this.open.update((value) => !value);
  }

  select(language: Language): void {
    this.locale.setLanguage(language);
    this.close(true);
  }

  close(restoreFocus: boolean): void {
    if (!this.open()) {
      return;
    }

    if (
      restoreFocus ||
      this.host.nativeElement.querySelector('.options')?.contains(this.document.activeElement)
    ) {
      this.trigger().nativeElement.focus();
    }

    this.open.set(false);
  }

  @HostListener('document:pointerdown', ['$event'])
  outside(event: PointerEvent): void {
    if (event.target instanceof Node && !this.host.nativeElement.contains(event.target)) {
      this.close(false);
    }
  }

  @HostListener('document:focusin', ['$event'])
  focusOutside(event: FocusEvent): void {
    if (event.target instanceof Node && !this.host.nativeElement.contains(event.target)) {
      this.close(false);
    }
  }

  @HostListener('keydown', ['$event'])
  keydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.open()) {
      event.preventDefault();
      this.close(true);
    } else if (this.open() && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const options = Array.from(
        this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.language-option'),
      );
      const index = options.indexOf(this.document.activeElement as HTMLButtonElement);
      const current = index < 0 && event.key === 'ArrowUp' ? 0 : index;
      options[
        (current + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length
      ]?.focus();
    }
  }
}
