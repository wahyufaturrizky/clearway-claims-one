import { HttpClient, httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { interval } from 'rxjs';
import { Assistant } from '../features/assistant/assistant';
import { Credit } from '../shared/credit';
import { Icon } from '../shared/icon';
import { Auth } from './auth';
import { AgoPipe } from './format';
import { AppNotification, MARKETS } from './models';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatMenuModule, MatButtonModule, Assistant, Credit, Icon, AgoPipe],
  template: `
    <header>
      <div class="bar">
        <a class="brand" routerLink="/"><img src="favicon.svg" alt="" width="30" height="30" />Clearway</a>
        <nav aria-label="Main">
          @if (user()?.role === 'CLAIMANT') {
            <a routerLink="/my-claims" routerLinkActive="on">My claims</a>
          } @else {
            <a routerLink="/staff/queue" routerLinkActive="on">Claims</a>
            <a routerLink="/staff/overview" routerLinkActive="on">Overview</a>
          }
        </nav>
        <button class="round" type="button" [matMenuTriggerFor]="inbox" (menuClosed)="markRead()"
                [attr.aria-label]="unread() + ' unread notifications'">
          <app-icon name="bell" />
          @if (unread()) { <span class="badge">{{ unread() }}</span> }
        </button>
        <mat-menu #inbox="matMenu" xPosition="before" class="inbox">
          @for (item of notifications.value(); track item.id) {
            <button mat-menu-item (click)="open(item)">
              <span class="note" [class.unread]="!item.readAt">
                <strong>{{ item.title }}</strong>
                <span>{{ item.message }}</span>
                <small>{{ item.createdAt | ago }}</small>
              </span>
            </button>
          } @empty { <p class="none">No notifications yet.</p> }
        </mat-menu>
        <a class="who" routerLink="/profile" [attr.aria-label]="(user()?.name ?? '') + ' ' + place() + ', profile details'">
          <strong>{{ user()?.name }}</strong>
          <span>{{ place() }}</span>
          <app-icon name="person" />
        </a>
        <button class="round" type="button" (click)="auth.logout()" aria-label="Sign out"><app-icon name="logout" /></button>
      </div>
    </header>
    <main><router-outlet /></main>
    <footer><app-credit /></footer>
    @defer (on idle) { <app-assistant /> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 100dvh; }
    main { flex: 1; }
    /* Leaves room for the assistant button in the corner. */
    footer { display: flex; justify-content: flex-end; align-items: center; min-height: 102px; padding: 0 230px 0 24px; }
    header { position: sticky; top: 0; z-index: 10; background: var(--road); color: #fff; }
    .bar { display: flex; align-items: center; gap: 12px; max-width: 1200px; height: 68px; margin: 0 auto; padding: 0 24px; }
    .brand { display: flex; align-items: center; gap: 10px; color: #fff; text-decoration: none; font: 700 1.25rem var(--display); letter-spacing: -0.02em; }
    .brand img { border-radius: 8px; box-shadow: 0 0 0 1px #ffffff30; }
    nav { display: flex; align-self: stretch; gap: 4px; margin: 0 auto 0 24px; }
    nav a { display: flex; align-items: center; padding: 0 14px; color: #b9d0d5; text-decoration: none; font-weight: 550; border-bottom: 3px solid transparent; border-top: 3px solid transparent; }
    nav a:hover { color: #fff; }
    nav a.on { color: #fff; border-bottom-color: var(--signal); }
    .round { position: relative; display: grid; place-items: center; width: 42px; height: 42px; border: 0; border-radius: 50%; background: #ffffff14; color: #fff; cursor: pointer; }
    .round:hover { background: #ffffff29; }
    .badge { position: absolute; top: -3px; right: -3px; min-width: 20px; padding: 0 5px; border-radius: 99px; background: var(--signal); color: var(--road-deep); font: 700 0.75rem/20px 'Figtree Variable'; }
    .who { display: grid; padding: 4px 6px; border-radius: 8px; color: #fff; line-height: 1.25; font-size: 0.9rem; text-align: right; text-decoration: none; }
    .who:hover { background: #ffffff14; }
    .who app-icon { display: none; }
    .who span { color: #b9d0d5; font-size: 0.8rem; }
    .note { display: grid; padding: 8px 0 8px 14px; line-height: 1.35; white-space: normal; border-left: 3px solid transparent; }
    .note.unread { border-left-color: var(--signal); }
    .note span, .note small { color: var(--muted); }
    .none { padding: 16px 20px; color: var(--muted); }
    @media (max-width: 640px) { footer { justify-content: flex-start; min-height: 88px; padding: 0 88px 0 16px; } .who { place-items: center; width: 42px; height: 42px; padding: 0; border-radius: 50%; background: #ffffff14; } .who strong, .who span { display: none; } .who app-icon { display: inline-flex; } .bar { padding: 0 16px; gap: 4px; } nav { margin-left: 4px; } nav a { padding: 0 6px; } .brand { font-size: 0; gap: 0; } }
  `,
})
export class Shell {
  protected readonly auth = inject(Auth);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly user = this.auth.user;
  protected readonly notifications = httpResource<AppNotification[]>(() => '/api/notifications', { defaultValue: [] });
  protected readonly unread = computed(() =>
    this.notifications.hasValue() ? this.notifications.value().filter((n) => !n.readAt).length : 0,
  );
  protected readonly place = computed(() => {
    const user = this.user();
    const market = user?.market ? MARKETS[user.market] : 'All markets';
    return user?.role === 'CLAIMANT' ? market : `${user?.role === 'MANAGER' ? 'Manager' : 'Claims officer'}, ${market}`;
  });

  constructor() {
    interval(8_000).pipe(takeUntilDestroyed()).subscribe(() => this.notifications.reload());
  }

  protected open(item: AppNotification) {
    this.router.navigate([this.user()?.role === 'CLAIMANT' ? '/my-claims' : '/staff/claims', item.claimId]);
  }

  protected markRead() {
    if (this.unread()) this.http.post('/api/notifications/read', null).subscribe(() => this.notifications.reload());
  }
}
