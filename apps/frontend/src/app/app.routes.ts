import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./shell').then((m) => m.Shell),
    children: [
      { path: '', title: 'Weather App', loadComponent: () => import('./home').then((m) => m.Home) },
    ],
  },
  { path: 'error/:kind', loadComponent: () => import('./error-page').then((m) => m.ErrorPage) },
  { path: '**', loadComponent: () => import('./error-page').then((m) => m.ErrorPage) },
];
