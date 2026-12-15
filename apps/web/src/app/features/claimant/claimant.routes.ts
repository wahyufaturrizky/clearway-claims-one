import { Routes } from '@angular/router';

export default [
  { path: '', title: 'My claims · Clearway', loadComponent: () => import('./my-claims').then((m) => m.MyClaims) },
  { path: 'new', title: 'Report an incident · Clearway', loadComponent: () => import('./new-claim').then((m) => m.NewClaimPage) },
  { path: ':id', title: 'Claim · Clearway', loadComponent: () => import('../claim/claim-page').then((m) => m.ClaimPageView) },
] satisfies Routes;
