import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { Auth, allow } from './core/auth';

export const routes: Routes = [
  { path: 'login', title: 'Sign in · Clearway', loadComponent: () => import('./features/auth/login').then((m) => m.Login) },
  { path: 'login/callback', title: 'Signing in · Clearway', loadComponent: () => import('./features/auth/login-callback').then((m) => m.LoginCallback) },
  {
    path: '',
    canActivate: [() => (inject(Auth).user() ? true : inject(Router).parseUrl('/login'))],
    loadComponent: () => import('./core/shell').then((m) => m.Shell),
    children: [
      { path: 'my-claims', canActivate: [allow('CLAIMANT')], loadChildren: () => import('./features/claimant/claimant.routes') },
      { path: 'staff', canActivate: [allow('OFFICER', 'MANAGER')], loadChildren: () => import('./features/staff/staff.routes') },
      { path: 'profile', title: 'Profile details · Clearway', loadComponent: () => import('./features/profile/profile').then((m) => m.Profile) },
      { path: '', pathMatch: 'full', canActivate: [() => inject(Router).parseUrl(inject(Auth).home())], children: [] },
    ],
  },
  { path: '**', redirectTo: '' },
];
