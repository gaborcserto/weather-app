import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronDown } from '@ng-icons/lucide';
import type { Chart } from 'chart.js';

import { mediaQuery } from '../../../core/media-query';
import { LanguageService } from '../../../language.service';
import { ThemeService } from '../../../theme.service';
import { weatherIconPath } from '../../weather-icon';
import { ForecastDay, ForecastMeasure } from '../forecast.types';
import { ChartStyle, forecastChartConfiguration, ICON_SIZE } from './chart-configuration';

@Component({
  selector: 'app-forecast-chart',
  imports: [NgIcon],
  providers: [provideIcons({ lucideChevronDown })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './chart.html',
  styleUrl: './chart.scss',
})
export class ForecastChart {
  readonly locale = inject(LanguageService);
  readonly data = input.required<readonly ForecastDay[]>();
  readonly measure = input.required<ForecastMeasure>();
  readonly unitSymbol = input('°C');
  /** True once Chart.js could not be loaded; the table remains the complete representation. */
  readonly failed = signal(false);

  readonly chartLabel = computed(() =>
    this.locale.format('forecastChartLabel', {
      days: this.data().length,
      measure:
        this.measure() === 'temperature'
          ? this.locale.text().temperature
          : this.locale.text().precipitation,
    }),
  );

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly theme = inject(ThemeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly systemScheme = signal(0);
  private readonly library = signal<typeof Chart | null>(null);
  private readonly numbers = computed(
    () => new Intl.NumberFormat(this.locale.language(), { maximumFractionDigits: 1 }),
  );
  /** One image per icon, loaded once and shared by every redraw. */
  private readonly icons = new Map<string, HTMLImageElement>();
  private chart: Chart<'line' | 'bar'> | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const scheme = mediaQuery(this.host.ownerDocument, '(prefers-color-scheme: dark)');
      const changed = (): void => this.systemScheme.update((count) => count + 1);

      scheme?.addEventListener('change', changed);
      destroyRef.onDestroy(() => scheme?.removeEventListener('change', changed));
      import('./chart-setup').then(
        ({ Chart: library }) => this.library.set(library),
        () => this.failed.set(true),
      );
    });

    effect(() => {
      const library = this.library();

      if (library) {
        this.draw(library);
      }
    });

    destroyRef.onDestroy(() => this.chart?.destroy());
  }

  /** Localized value with its unit, or the unavailable label; never an estimate. */
  value(value: number | null, suffix: string): string {
    return value === null
      ? this.locale.text().notAvailable
      : `${this.numbers().format(value)}${suffix}`;
  }

  /** Redraws on data, measure, unit, language, theme or colour scheme changes. */
  private draw(library: typeof Chart): void {
    const days = this.data();
    const numbers = this.numbers();
    const configuration = forecastChartConfiguration({
      days,
      measure: this.measure(),
      text: this.locale.text(),
      unitSymbol: this.unitSymbol(),
      style: this.style(),
      icons: days.map((day) => this.icon(weatherIconPath(day.icon))),
      formatNumber: (value) => numbers.format(value),
      formatValue: (value, suffix) => this.value(value, suffix),
    });

    untracked(() => {
      this.chart?.destroy();
      this.chart = new library(this.canvas().nativeElement, configuration);
    });
  }

  /** Canvas colours and text follow the theme and the user's text size and motion settings. */
  private style(): ChartStyle {
    this.theme.preference();
    this.systemScheme();
    const style = getComputedStyle(this.host);
    const rootSize = parseFloat(getComputedStyle(this.host.ownerDocument.documentElement).fontSize);

    return {
      text: style.getPropertyValue('--color-text-secondary').trim() || '#475569',
      grid: style.getPropertyValue('--color-border').trim() || '#cbd5e1',
      fontSize: Math.round((Number.isFinite(rootSize) ? rootSize : 16) * 0.8125),
      fontFamily: style.fontFamily,
      iconShadow:
        style.getPropertyValue('--color-forecast-icon-shadow').trim() || 'rgb(23 56 86 / 62%)',
      surface: style.getPropertyValue('--color-surface').trim() || '#ffffff',
      maximumLabel: style.getPropertyValue('--color-chart-maximum-label').trim() || '#9a5f12',
      minimumLabel: style.getPropertyValue('--color-chart-minimum-label').trim() || '#256f9c',
      reducedMotion:
        mediaQuery(this.host.ownerDocument, '(prefers-reduced-motion: reduce)')?.matches ?? false,
    };
  }

  private icon(path: string): HTMLImageElement {
    let image = this.icons.get(path);

    if (!image) {
      image = new Image(ICON_SIZE, ICON_SIZE);
      image.addEventListener('load', () => this.chart?.draw(), { once: true });
      image.src = path;
      this.icons.set(path, image);
    }

    return image;
  }
}
