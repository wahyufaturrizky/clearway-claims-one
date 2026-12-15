import { Routes } from '@angular/router';

export default [
  { path: '', pathMatch: 'full', redirectTo: 'queue' },
  { path: 'queue', title: 'Claims · Clearway', loadComponent: () => import('./queue').then((m) => m.Queue) },
  { path: 'overview', title: 'Overview · Clearway', loadComponent: () => import('./overview').then((m) => m.Overview) },
  { path: 'claims/:id', title: 'Claim · Clearway', loadComponent: () => import('../claim/claim-page').then((m) => m.ClaimPageView) },
] satisfies Routes;
