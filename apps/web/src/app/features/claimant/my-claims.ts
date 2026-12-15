import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { interval } from 'rxjs';
import { Auth } from '../../core/auth';
import { DayPipe, MoneyPipe } from '../../core/format';
import { ClaimSummary, TYPE_LABELS } from '../../core/models';
import { ClaimRoute } from '../../shared/claim-route';
import { Icon } from '../../shared/icon';
import { StatusChip } from '../../shared/status-chip';

@Component({
  selector: 'app-my-claims',
  imports: [RouterLink, MatButtonModule, ClaimRoute, Icon, StatusChip, DayPipe, MoneyPipe],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Hello, {{ firstName }}</h1>
          <p class="muted">{{ summary() }}</p>
        </div>
        <a mat-flat-button class="big" routerLink="new">Report an incident</a>
      </div>

      @for (claim of needsReply(); track claim.id) {
        <a class="reply" [routerLink]="claim.id">
          <app-icon name="message" [size]="26" />
          <span><strong>We have a question about {{ claim.reference }}</strong>Your claim is paused until you answer.</span>
          <span class="go">Answer now <app-icon name="arrow" /></span>
        </a>
      }

      @if (claims.error()) {
        <div class="card empty"><h2>We could not load your claims</h2><button mat-stroked-button (click)="claims.reload()">Try again</button></div>
      } @else {
        <div class="list">
          @for (claim of claims.value(); track claim.id) {
            <a class="card claim" [routerLink]="claim.id">
              <div class="top">
                <span class="type"><app-icon [name]="claim.type === 'MOTOR' ? 'car' : 'home'" [size]="24" /></span>
                <div>
                  <h2>{{ types[claim.type] }} claim</h2>
                  <p class="muted small">{{ claim.reference }}, {{ claim.incidentDate | day }}</p>
                </div>
                <app-status [status]="claim.status" [forClaimant]="true" />
              </div>
              <app-claim-route [status]="claim.status" [forClaimant]="true" />
              <div class="foot">
                <span class="muted">{{ claim.incidentLocation }}</span>
                <strong class="num">{{ claim.approvedAmount ?? claim.claimedAmount | money: claim.currency }}<small>{{ claim.approvedAmount ? 'approved' : 'claimed' }}</small></strong>
              </div>
            </a>
          } @empty {
            @if (!claims.isLoading()) {
              <div class="card empty">
                <h2>No claims yet</h2>
                <p>If something happened to your car or home, report it here. It takes about three minutes.</p>
                <a mat-flat-button routerLink="new">Report an incident</a>
              </div>
            }
          }
        </div>
      }
    </div>
  `,
  styles: `
    .reply { display: flex; align-items: center; gap: 18px; margin-bottom: 20px; padding: 18px 24px; border-radius: var(--radius); background: var(--signal); color: var(--road-deep); text-decoration: none; }
    .reply > span:nth-child(2) { flex: 1; display: grid; }
    .go app-icon { transition: transform 0.2s; }
    .reply:hover .go app-icon { transform: translateX(5px); }
    .go { display: flex; align-items: center; gap: 8px; font-weight: 650; white-space: nowrap; }
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 480px), 1fr)); gap: 20px; }
    .list .empty { grid-column: 1 / -1; }
    .claim { display: grid; gap: 24px; color: inherit; text-decoration: none; transition: border-color 0.15s, box-shadow 0.2s, transform 0.2s; }
    .claim:hover { transform: translateY(-3px); border-color: var(--petrol); box-shadow: 0 10px 30px -14px #0b354059; }
    .top { display: flex; align-items: center; gap: 14px; }
    .top div { flex: 1; }
    .type { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 12px; background: var(--petrol-soft); color: var(--petrol); }
    .foot { display: flex; justify-content: space-between; align-items: end; gap: 16px; padding-top: 16px; border-top: 1px solid var(--line); font-size: 0.92rem; }
    .foot strong { font-size: 1.1rem; white-space: nowrap; }
    .foot small { margin-left: 6px; color: var(--muted); font-weight: 400; }
    @media (max-width: 640px) { .reply { display: grid; grid-template-columns: auto 1fr; padding: 16px 18px; } .go { grid-column: 2; } .top { flex-wrap: wrap; } }
  `,
})
export class MyClaims {
  protected readonly types = TYPE_LABELS;
  protected readonly firstName = inject(Auth).user()?.name.split(' ')[0];
  protected readonly claims = httpResource<ClaimSummary[]>(() => '/api/claims/mine');
  private readonly list = computed(() => (this.claims.hasValue() ? this.claims.value() : []));
  protected readonly needsReply = computed(() => this.list().filter((c) => c.status === 'INFO_REQUESTED'));
  protected readonly summary = computed(() => {
    const open = this.list().filter((c) => c.status !== 'SETTLED' && c.status !== 'REJECTED').length;
    if (!this.list().length) return 'Report an incident and follow it here.';
    return open === 0 ? 'All your claims are closed.' : `You have ${open} open ${open === 1 ? 'claim' : 'claims'}.`;
  });

  constructor() {
    interval(10_000).pipe(takeUntilDestroyed()).subscribe(() => this.claims.reload());
  }
}
