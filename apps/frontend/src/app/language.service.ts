import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

const messages = {
  en: {
    skip: 'Skip to content',
    search: 'Search for a location',
    searchHint: 'Location search will be available in a future update.',
    language: 'Language',
    theme: 'Theme',
    system: 'System',
    light: 'Light',
    dark: 'Dark',
    dashboard: 'Weather dashboard',
    intro: 'Your weather, at a glance',
    location: 'Choose a location to get started',
    feelsLike: 'Feels like',
    nameDays: 'Name days',
    holidays: 'Holidays',
    unavailable: 'Weather data is not connected yet.',
    weatherEmpty: 'No current weather is available.',
    loading: 'Loading weather…',
    refreshing: 'Refreshing weather…',
    stale: 'Showing previously saved weather.',
    offline: 'You are offline',
    weatherError: 'Weather could not be updated.',
    details: 'Weather details',
    detailsEmpty: 'Measurements will appear when weather data is available.',
    favorites: 'Favorite locations',
    news: 'News',
    forecast: 'Forecast',
    forecastEmpty: 'Forecasts will appear here when weather data is available.',
    forecastError: 'The forecast could not be updated.',
    days: 'Forecast length',
    seven: '7 days',
    fourteen: '14 days',
    measure: 'Forecast view',
    temperature: 'Temperature',
    precipitation: 'Precipitation',
    footer: 'Weather App',
    notFound: 'Page not found',
    unexpected: 'Something went wrong',
    service: 'Service unavailable',
    recovery: 'Please try again later.',
    home: 'Back to dashboard',
    retry: 'Try again',
  },
  hu: {
    skip: 'Ugrás a tartalomra',
    search: 'Hely keresése',
    searchHint: 'A helykeresés egy későbbi frissítésben lesz elérhető.',
    language: 'Nyelv',
    theme: 'Téma',
    system: 'Rendszer',
    light: 'Világos',
    dark: 'Sötét',
    dashboard: 'Időjárás áttekintés',
    intro: 'Az időjárás egy pillantásra',
    location: 'Kezdéshez válasszon egy helyet',
    feelsLike: 'Hőérzet',
    nameDays: 'Névnapok',
    holidays: 'Ünnepnapok',
    unavailable: 'Az időjárási adatok még nincsenek csatlakoztatva.',
    weatherEmpty: 'Jelenleg nem állnak rendelkezésre aktuális időjárási adatok.',
    loading: 'Időjárás betöltése…',
    refreshing: 'Időjárás frissítése…',
    stale: 'Korábban mentett időjárási adatok láthatók.',
    offline: 'Nincs internetkapcsolat',
    weatherError: 'Az időjárás nem frissíthető.',
    details: 'Részletes időjárás',
    detailsEmpty: 'A mérési adatok itt jelennek meg, amint elérhetők.',
    favorites: 'Kedvenc helyek',
    news: 'Hírek',
    forecast: 'Előrejelzés',
    forecastEmpty: 'Az előrejelzés itt jelenik meg, amint elérhető.',
    forecastError: 'Az előrejelzés nem frissíthető.',
    days: 'Előrejelzés hossza',
    seven: '7 nap',
    fourteen: '14 nap',
    measure: 'Előrejelzés nézete',
    temperature: 'Hőmérséklet',
    precipitation: 'Csapadék',
    footer: 'Weather App',
    notFound: 'Az oldal nem található',
    unexpected: 'Valami hiba történt',
    service: 'A szolgáltatás nem érhető el',
    recovery: 'Kérjük, próbálja újra később.',
    home: 'Vissza az áttekintéshez',
    retry: 'Újrapróbálás',
  },
} as const;

export type Language = keyof typeof messages;

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly document = inject(DOCUMENT);
  readonly language = signal<Language>(this.initialLanguage());
  readonly text = computed(() => messages[this.language()]);

  constructor() {
    this.apply();
  }

  setLanguage(language: Language): void {
    this.language.set(language);
    this.apply();

    try {
      this.document.defaultView?.localStorage.setItem('weather-app.language', language);
    } catch {
      /* Optional preference storage. */
    }
  }

  private initialLanguage(): Language {
    try {
      const stored = this.document.defaultView?.localStorage.getItem('weather-app.language');

      if (stored === 'hu' || stored === 'en') {
        return stored;
      }
    } catch {
      /* Fall back to the browser language. */
    }

    return this.document.defaultView?.navigator.language.toLowerCase().startsWith('hu')
      ? 'hu'
      : 'en';
  }

  private apply(): void {
    this.document.documentElement.lang = this.language();
  }
}
