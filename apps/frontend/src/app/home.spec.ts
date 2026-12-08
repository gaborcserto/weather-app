import { TestBed } from '@angular/core/testing';

import { Home } from './home';

describe('dashboard optional sections', () => {
  it.each([
    { favorites: false, news: false },
    { favorites: true, news: false },
    { favorites: false, news: true },
    { favorites: true, news: true },
  ])('shows only populated, enabled sections: $favorites / $news', async ({ favorites, news }) => {
    const fixture = TestBed.createComponent(Home);
    fixture.componentRef.setInput(
      'favorites',
      favorites
        ? [{ name: 'Example city', localTime: '10:00', temperature: '18 °C', icon: 'clear-day' }]
        : [],
    );
    fixture.componentRef.setInput('newsEnabled', news);
    fixture.componentRef.setInput(
      'articles',
      news
        ? [
            {
              title: 'Example article',
              source: 'Example source',
              published: '10:00',
              category: 'News',
              url: 'https://example.com',
            },
          ]
        : [],
    );
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(!!element.querySelector('#favorites-heading')).toBe(favorites);
    expect(!!element.querySelector('#news-heading')).toBe(news);
  });

  it('hides news with no followed articles', async () => {
    const fixture = TestBed.createComponent(Home);
    fixture.componentRef.setInput('newsEnabled', true);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('#news-heading')).toBeNull();
  });
});

it('displays supplied weather measurements and calendar information', async () => {
  const fixture = TestBed.createComponent(Home);
  fixture.componentRef.setInput('weather', {
    location: 'Example city',
    date: '2 December',
    time: '10:00',
    temperature: '18 °C',
    apparentTemperature: '16 °C',
    condition: 'Clear',
    icon: 'clear-day',
    details: [{ label: 'Humidity', value: '65%' }],
    nameDays: 'Example',
    holidays: ['Holiday'],
  });
  await fixture.whenStable();
  const text = (fixture.nativeElement as HTMLElement).textContent;

  expect(text).toContain('Example city');
  expect(text).toContain('18 °C');
  expect(text).toContain('65%');
  expect(text).toContain('Holiday');
});

it('keeps cached weather visible while showing a stale warning', async () => {
  const fixture = TestBed.createComponent(Home);
  fixture.componentRef.setInput('weather', {
    location: 'Example city',
    date: '2 December',
    time: '10:00',
    temperature: '18 °C',
    apparentTemperature: '16 °C',
    condition: 'Clear',
    icon: 'clear-day',
    details: [],
  });
  fixture.componentRef.setInput('weatherState', 'stale');
  await fixture.whenStable();
  const text = (fixture.nativeElement as HTMLElement).textContent;

  expect(text).toContain('Example city');
  expect(text).toContain('previously saved weather');
});

it('shows a loading message without inventing weather', async () => {
  const fixture = TestBed.createComponent(Home);
  fixture.componentRef.setInput('weatherState', 'loading');
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;

  expect(element.textContent).toContain('Loading weather');
  expect(element.querySelector('.skeleton')).not.toBeNull();
});

it.each([
  ['refreshing', 'Refreshing weather'],
  ['offline', 'You are offline'],
  ['error', 'Weather could not be updated'],
])('shows %s while retaining available weather', async (state, message) => {
  const fixture = TestBed.createComponent(Home);
  fixture.componentRef.setInput('weather', {
    location: 'Example city',
    date: '2 December',
    time: '10:00',
    temperature: '18 °C',
    apparentTemperature: '16 °C',
    condition: 'Clear',
    icon: 'clear-day',
    details: [],
  });
  fixture.componentRef.setInput('weatherState', state);
  await fixture.whenStable();
  const text = (fixture.nativeElement as HTMLElement).textContent;

  expect(text).toContain('Example city');
  expect(text).toContain(message);
});

it('shows a current-weather empty message when no observation is available', async () => {
  const fixture = TestBed.createComponent(Home);
  fixture.componentRef.setInput('weatherState', 'empty');
  await fixture.whenStable();

  expect((fixture.nativeElement as HTMLElement).querySelector('.hero')?.textContent).toContain(
    'No current weather is available.',
  );
});

it('isolates a forecast failure from current weather', async () => {
  const fixture = TestBed.createComponent(Home);
  fixture.componentRef.setInput('weather', {
    location: 'Example city',
    date: '2 December',
    time: '10:00',
    temperature: '18 °C',
    apparentTemperature: '16 °C',
    condition: 'Clear',
    icon: 'clear-day',
    details: [],
  });
  fixture.componentRef.setInput('weatherState', 'ready');
  fixture.componentRef.setInput('forecastState', 'error');
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;

  expect(element.querySelector('.hero')?.textContent).toContain('Example city');
  expect(element.querySelector('.forecast [role="alert"]')?.textContent).toContain(
    'The forecast could not be updated.',
  );
});
