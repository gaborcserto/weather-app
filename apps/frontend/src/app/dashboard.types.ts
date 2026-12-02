export interface FavoriteLocation {
  name: string;
  localTime: string;
  temperature: string;
  icon: 'clear-day' | 'clear-night' | 'overcast';
}

export interface NewsArticle {
  title: string;
  source: string;
  published: string;
  category: string;
  url: string;
  imageUrl?: string;
}

export interface CurrentWeather {
  location: string;
  date: string;
  time: string;
  temperature: string;
  apparentTemperature: string;
  condition: string;
  icon: 'clear-day' | 'clear-night' | 'overcast';
  details: readonly { label: string; value: string }[];
  nameDays?: string;
  holidays?: readonly string[];
}
