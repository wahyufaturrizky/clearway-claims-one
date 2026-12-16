import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { interval } from 'rxjs';
import { Auth } from '../../core/auth';
import { MoneyPipe, daysSince } from '../../core/format';
import { ClaimStatus, Exposure, MARKETS, Market, OfficerWorkload, StatusCount } from '../../core/models';

@Component({
  selector: 'app-overview',
  imports: [MatFormFieldModule, MatSelectModule, MatButtonModule, MoneyPipe],
  template: `
    <div class="page stack">
      <div class="page-head">
        <div><h1>Overview</h1><p class="muted">{{ scope() }}, updated every 15 seconds</p></div>
        @if (isManager) {
          <mat-form-field>
            <mat-label>Market</mat-label>
            <mat-select [value]="market()" (valueChange)="market.set($event)">
              <mat-option [value]="null">All markets</mat-option>
              @for (m of marketCodes; track m) { <mat-option [value]="m">{{ markets[m] }}</mat-option> }
            </mat-select>
          </mat-form-field>
        }
      </div>

      @if (failed()) {
        <div class="card empty"><h2>We could not load the overview</h2><button mat-stroked-button (click)="reload()">Try again</button></div>
      } @else {
        <section class="lanes" aria-label="Open claims by stage">
          @for (stage of stages(); track stage.label) {
            <div [class.attention]="stage.attention && stage.count"><strong class="num">{{ stage.count }}</strong><span>{{ stage.label }}</span></div>
          }
        </section>

        <section class="card stack">
          <div>
            <h2>Outstanding liability</h2>
            <p class="muted">Reserves on claims in progress plus approved amounts not yet paid. Currencies are never added together.</p>
          </div>
          <div class="legend small"><span class="r">Reserved</span><span class="a">Approved, not paid</span></div>
          <div class="exposure">
            @for (row of rows(); track row.market) {
              <article>
                <h3>{{ markets[row.market] }}</h3>
                <p class="total num">{{ row.total | money: row.currency }}</p>
                <div class="bar" role="img" [attr.aria-label]="share(row) + '% reserved, ' + (100 - share(row)) + '% approved and not paid'">
                  @if (row.total) { <i class="r" [style.flex-grow]="row.reserved"></i><i class="a" [style.flex-grow]="row.approvedUnpaid"></i> }
                </div>
                <p class="small muted num">{{ row.reserved | money: row.currency }} reserved, {{ row.approvedUnpaid | money: row.currency }} approved</p>
                <p class="small" [class.warn]="row.claimsWithoutReserve">{{ row.openClaims }} open, {{ row.claimsWithoutReserve }} without a reserve</p>
              </article>
            } @empty { @if (!exposure.isLoading()) { <p class="muted">No open claims, so no outstanding liability.</p> } }
          </div>
          @if (unreserved()) {
            <p class="notice">{{ unreserved() }} open {{ unreserved() === 1 ? 'claim has' : 'claims have' }} no reserve yet, so the real liability is higher than shown.</p>
          }
        </section>

        <section class="card stack">
          <h2>Team workload</h2>
          <div class="scroll">
            <table>
              <thead><tr><th>Officer</th><th>Open claims</th><th class="right">To be paid</th><th class="right">Oldest open</th><th class="right">Decided, 30 days</th><th class="right">Average to decide</th></tr></thead>
              <tbody>
                @for (o of team(); track o.officerId) {
                  <tr>
                    <td><strong>{{ o.officerName }}</strong><small>{{ markets[o.market] }}</small></td>
                    <td><div class="load"><span class="track"><i class="r" [style.width.%]="(o.underReview / busiest()) * 100"></i><i class="w" [style.width.%]="((o.waitingForClaimant + o.awaitingSignOff) / busiest()) * 100"></i></span>
                      <span class="num">{{ open(o) }}</span></div><small>{{ o.underReview }} in review, {{ o.waitingForClaimant }} waiting for claimant{{ o.awaitingSignOff ? ', ' + o.awaitingSignOff + ' with manager' : '' }}</small></td>
                    <td class="right num">{{ o.awaitingSettlement }}</td>
                    <td class="right num">{{ o.oldestOpenSince ? days(o.oldestOpenSince) : '–' }}</td>
                    <td class="right num">{{ o.decidedLast30Days }}</td>
                    <td class="right num">{{ o.averageDaysToDecision === null ? '–' : o.averageDaysToDecision.toFixed(1) + ' days' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    .page-head { margin-bottom: 4px; }
    .lanes { display: grid; grid-template-columns: repeat(5, 1fr); border-radius: var(--radius); background: var(--road); color: #fff; overflow: hidden; }
    .lanes div { position: relative; display: grid; gap: 2px; padding: 26px 24px; }
    .lanes div + div::before { content: ''; position: absolute; left: 0; top: 22px; bottom: 22px; border-left: 3px dashed #ffffff40; }
    .lanes strong { font: 700 3rem/1 var(--display); letter-spacing: -0.03em; }
    .lanes .attention strong { color: var(--signal); }
    .lanes span { color: #c5dade; }
    .legend { display: flex; gap: 20px; color: var(--muted); }
    .legend span::before { content: ''; display: inline-block; width: 11px; height: 11px; margin-right: 7px; border-radius: 3px; }
    .r, .legend .r::before { background: var(--petrol); } .a, .legend .a::before { background: var(--signal); } .w { background: #9cc3cb; }
    .legend span { background: none; }
    .exposure { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 32px 40px; }
    .total { margin: 2px 0 10px; font: 700 1.55rem/1.2 var(--display); letter-spacing: -0.02em; }
    .bar { display: flex; gap: 2px; height: 12px; margin-bottom: 10px; border-radius: 6px; overflow: hidden; background: var(--line); }
    .bar i { flex-basis: 0; transition: flex-grow 0.5s; }
    .track i { transition: width 0.5s; }
    .bar, .track { animation: grow 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both; transform-origin: left; }
    @keyframes grow { from { transform: scaleX(0); } }
    .warn { color: #7a5200; font-weight: 600; }
    .notice { padding: 12px 16px; border-radius: 10px; background: var(--signal-soft); }
    .scroll { overflow-x: auto; }
    table { width: 100%; min-width: 760px; border-collapse: collapse; }
    th { padding: 0 12px 10px 0; color: var(--muted); font-size: 0.875rem; font-weight: 550; text-align: left; }
    td { padding: 14px 12px 14px 0; border-top: 1px solid var(--line); }
    td small { display: block; color: var(--muted); }
    .right { text-align: right; }
    .load { display: flex; align-items: center; gap: 12px; font-weight: 650; }
    .track { display: flex; width: 190px; height: 12px; border-radius: 6px; overflow: hidden; background: #eaf0f1; }
    @media (max-width: 720px) { .lanes { grid-template-columns: 1fr 1fr; } .lanes div:nth-child(odd)::before { display: none; } }
  `,
})
export class Overview {
  private readonly user = inject(Auth).user();
  protected readonly isManager = this.user?.role === 'MANAGER';
  protected readonly markets = MARKETS;
  protected readonly marketCodes = Object.keys(MARKETS) as Market[];
  protected readonly market = signal<Market | null>(this.user?.market ?? null);
  private readonly params = computed(() => {
    const market = this.market();
    return (market ? { market } : {}) as Record<string, string>;
  });
  private readonly status = httpResource<StatusCount[]>(() => ({ url: '/api/reports/status', params: this.params() }));
  private readonly workload = httpResource<OfficerWorkload[]>(() => ({ url: '/api/reports/workload', params: this.params() }));
  protected readonly exposure = httpResource<Exposure[]>(() => ({ url: '/api/reports/exposure', params: this.params() }));

  protected readonly open = (o: OfficerWorkload) => o.underReview + o.waitingForClaimant + o.awaitingSignOff;
  protected readonly failed = computed(() => !!(this.status.error() || this.workload.error() || this.exposure.error()));
  protected readonly rows = computed(() => (this.exposure.hasValue() ? this.exposure.value() : []));
  protected readonly team = computed(() => (this.workload.hasValue() ? this.workload.value() : []));
  protected readonly busiest = computed(() => Math.max(1, ...this.team().map(this.open)));
  protected readonly unreserved = computed(() => this.rows().reduce((sum, row) => sum + row.claimsWithoutReserve, 0));
  protected readonly scope = computed(() => {
    const market = this.market();
    return market ? MARKETS[market] : 'All six markets';
  });
  protected readonly stages = computed(() => {
    const counts = this.status.hasValue() ? this.status.value() : [];
    const count = (status: ClaimStatus) => counts.find((c) => c.status === status)?.count ?? 0;
    return [
      { label: 'Waiting for an officer', count: count('SUBMITTED'), attention: true },
      { label: 'In review', count: count('UNDER_REVIEW'), attention: false },
      { label: 'Waiting for claimant', count: count('INFO_REQUESTED'), attention: false },
      { label: 'Waiting for a manager', count: count('AWAITING_SIGN_OFF'), attention: this.isManager },
      { label: 'Approved, to be paid', count: count('APPROVED'), attention: false },
    ];
  });

  constructor() {
    interval(15_000).pipe(takeUntilDestroyed()).subscribe(() => this.reload());
  }

  protected reload() {
    this.status.reload();
    this.workload.reload();
    this.exposure.reload();
  }
  protected share = (row: Exposure) => (row.total ? Math.round((row.reserved / row.total) * 100) : 0);
  protected days(since: string) {
    const days = daysSince(since);
    return days === 1 ? '1 day' : `${days} days`;
  }
}
