import { describe, expect, it } from 'vitest';

import type { GeocodingLocation } from '@weather-news/contracts';

import {
  localizedLocation,
  locationCountry,
  locationDetail,
  locationLabel,
  missingLanguages,
  SavedLocation,
  toSavedLocation,
  withTranslations,
} from './location';

const viennaHu: GeocodingLocation = {
  id: 2761369,
  name: 'Bécs',
  latitude: 48.20849,
  longitude: 16.37208,
  country: 'Ausztria',
  countryCode: 'AT',
  administrativeAreas: ['Wien', 'Wien Stadt'],
  timezone: 'Europe/Vienna',
};
const english = {
  name: 'Vienna',
  country: 'Austria',
  administrativeAreas: ['State of Vienna', 'Vienna'],
};

function savedVienna(): SavedLocation {
  const saved = toSavedLocation(viennaHu, 'hu');

  if (!saved) {
    throw new Error('Expected a saved location');
  }

  return saved;
}

describe('toSavedLocation', () => {
  it('records the place ID and the names as the language they were found in', () => {
    expect(savedVienna()).toEqual({
      id: 'AT:48.2085:16.3721',
      name: 'Bécs',
      country: 'Ausztria',
      countryCode: 'AT',
      latitude: 48.20849,
      longitude: 16.37208,
      timezone: 'Europe/Vienna',
      administrativeAreas: ['Wien', 'Wien Stadt'],
      placeId: 2761369,
      translations: {
        hu: { name: 'Bécs', country: 'Ausztria', administrativeAreas: ['Wien', 'Wien Stadt'] },
      },
    });
  });

  it('derives the same identity from either language', () => {
    const inEnglish = toSavedLocation({ ...viennaHu, ...english }, 'en');

    expect(inEnglish?.id).toBe(savedVienna().id);
  });

  it('omits an invalid place ID', () => {
    expect(toSavedLocation({ ...viennaHu, id: 0 }, 'hu')).not.toHaveProperty('placeId');
    expect(toSavedLocation({ ...viennaHu, id: undefined }, 'hu')).not.toHaveProperty('placeId');
  });
});

describe('localizedLocation', () => {
  it('shows the active language when it is resolved', () => {
    const vienna = withTranslations(savedVienna(), { en: english });

    expect(localizedLocation(vienna, 'hu').name).toBe('Bécs');
    expect(localizedLocation(vienna, 'en')).toEqual(english);
    expect(locationDetail(localizedLocation(vienna, 'en'))).toBe('State of Vienna, Austria');
    expect(locationDetail(localizedLocation(vienna, 'hu'))).toBe('Wien, Ausztria');
  });

  it('falls back to the other language, then to the names first saved', () => {
    expect(localizedLocation(savedVienna(), 'en').name).toBe('Bécs');

    const { translations: _translations, ...legacy } = savedVienna();

    expect(localizedLocation({ ...legacy, name: 'Wien' }, 'en')).toEqual({
      name: 'Wien',
      country: 'Ausztria',
      administrativeAreas: ['Wien', 'Wien Stadt'],
    });
  });
});

describe('prominent location labels', () => {
  const berlin = withTranslations(
    {
      id: 'DE:52.5244:13.4105',
      name: 'Berlin',
      country: 'Németország',
      countryCode: 'DE',
      latitude: 52.52437,
      longitude: 13.41053,
      timezone: 'Europe/Berlin',
      administrativeAreas: ['Land Berlin'],
    },
    {
      hu: { name: 'Berlin', country: 'Németország', administrativeAreas: ['Land Berlin'] },
      en: { name: 'Berlin', country: 'Germany', administrativeAreas: ['Land Berlin'] },
    },
  );
  const paris = {
    hu: { name: 'Párizs', country: 'Franciaország', administrativeAreas: ['Île-de-France'] },
    en: { name: 'Paris', country: 'France', administrativeAreas: ['Île-de-France', 'Paris'] },
  };

  it.each([
    ['hu', 'Berlin, Németország'],
    ['en', 'Berlin, Germany'],
  ] as const)('labels Berlin in %s without its administrative region', (language, label) => {
    expect(locationLabel(localizedLocation(berlin, language))).toBe(label);
  });

  it('labels Paris in both languages without Île-de-France', () => {
    expect(locationLabel(paris.hu)).toBe('Párizs, Franciaország');
    expect(locationLabel(paris.en)).toBe('Paris, France');
    expect(locationCountry(paris.hu)).toBe('Franciaország');
  });

  it('keeps administrative regions for search results', () => {
    expect(locationDetail(paris.hu)).toBe('Île-de-France, Franciaország');
    expect(localizedLocation(berlin, 'en').administrativeAreas).toEqual(['Land Berlin']);
  });

  it('omits a country that repeats the place name', () => {
    const singapore = { name: 'Singapore', country: 'singapore ', administrativeAreas: [] };

    expect(locationLabel(singapore)).toBe('Singapore');
    expect(locationCountry(singapore)).toBe('');
  });

  it('labels a place with missing country or name metadata without stray separators', () => {
    expect(locationLabel({ name: 'Bécs', country: ' ', administrativeAreas: ['Wien'] })).toBe(
      'Bécs',
    );
    expect(locationLabel({ name: '', country: 'Ausztria', administrativeAreas: [] })).toBe(
      'Ausztria',
    );
  });
});

describe('withTranslations', () => {
  it('adds names and the place ID without changing identity, coordinates or base names', () => {
    const { placeId: _placeId, ...withoutId } = savedVienna();
    const enriched = withTranslations(withoutId, { en: english }, 2761369);

    expect(enriched).toMatchObject({
      id: withoutId.id,
      name: 'Bécs',
      latitude: withoutId.latitude,
      longitude: withoutId.longitude,
      timezone: 'Europe/Vienna',
      placeId: 2761369,
    });
    expect(missingLanguages(enriched)).toEqual([]);
  });

  it('keeps names already resolved for a language', () => {
    const enriched = withTranslations(savedVienna(), {
      hu: { name: 'Other', country: 'Other', administrativeAreas: [] },
      en: english,
    });

    expect(enriched.translations?.hu?.name).toBe('Bécs');
    expect(missingLanguages(savedVienna())).toEqual(['en']);
  });
});
