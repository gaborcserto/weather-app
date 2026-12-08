import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { App } from '../src/app/app';
import { Home } from '../src/app/home';
import { Shell } from '../src/app/shell';

@Component({
  selector: 'app-fixture',
  imports: [Home],
  template: `<app-home
    [weather]="weather"
    weatherState="ready"
    [favorites]="favorites"
    [articles]="articles"
    [newsEnabled]="news"
    newsView="images"
  />`,
})
class Fixture {
  private readonly params = new URLSearchParams(location.search);
  readonly news = this.params.has('news');
  readonly weather = {
    location: 'Hosszú nevű példa település / Example location',
    date: '2 December 2026',
    time: '10:00',
    temperature: '18 °C',
    apparentTemperature: '16 °C',
    condition: 'Partly cloudy',
    icon: 'clear-day' as const,
    details: [
      { label: 'Humidity / Páratartalom', value: '65%' },
      { label: 'Wind speed / Szélsebesség', value: '12 km/h' },
    ],
    nameDays: 'Example',
    holidays: ['Example holiday'],
  };
  readonly favorites = this.params.has('favorites')
    ? [
        {
          name: 'Example city with a long name',
          localTime: '10:00',
          temperature: '18 °C',
          icon: 'clear-night' as const,
        },
      ]
    : [];
  readonly articles = this.news
    ? [
        {
          title: 'Example article title with a longer headline for layout testing',
          source: 'Example source',
          published: '10:00',
          category: 'Example',
          url: 'https://example.com',
        },
      ]
    : [];
}
bootstrapApplication(App, {
  providers: [
    provideRouter([{ path: '', component: Shell, children: [{ path: '', component: Fixture }] }]),
  ],
}).catch(console.error);
