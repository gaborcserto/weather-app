import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'Dashboard',
    loadComponent: () => import('./home').then((module) => module.Home),
  },
  { path: '**', redirectTo: '' },
];
