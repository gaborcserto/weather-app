import { Routes } from '@angular/router';

import { ErrorPage } from './error/error-page';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./shell/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        title: 'appTitle',
        loadComponent: () => import('./home/home').then((m) => m.Home),
      },
      {
        path: 'favorites',
        title: 'favorites',
        loadComponent: () => import('./favorites/favorites-page').then((m) => m.FavoritesPage),
      },
      {
        path: 'news',
        title: 'news',
        loadComponent: () => import('./news/news-page').then((m) => m.NewsPage),
      },
      {
        path: 'news/:sourceId',
        title: 'news',
        loadComponent: () => import('./news/news-page').then((m) => m.NewsPage),
      },
    ],
  },
  // Eager: the error page must render when lazy chunks cannot load, for example while offline.
  { path: 'error/:kind', component: ErrorPage },
  { path: '**', component: ErrorPage },
];
