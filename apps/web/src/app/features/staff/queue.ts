import { httpResource } from '@angular/common/http';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, interval } from 'rxjs';
import { Auth } from '../../core/auth';
import { MoneyPipe, daysSince } from '../../core/format';
import { ClaimPage, ClaimStatus, ClaimSummary, ClaimType, MARKETS, Market, STATUS_LABELS, TYPE_LABELS } from '../../core/models';
import { Icon } from '../../shared/icon';
import { StatusChip } from '../../shared/status-chip';

type View = 'UNASSIGNED' | 'MINE' | 'ANY';
const OPEN: ClaimStatus[] = ['SUBMITTED', 'UNDER_REVIEW', 'INFO_REQUESTED', 'AWAITING_SIGN_OFF', 'APPROVED'];

@Component({
  selector: 'app-queue',
  imports: [RouterLink, MatTableModule, MatPaginatorModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, Icon, StatusChip, MoneyPipe],
  template: `
    <div class="page">
      <div class="page-head">
        <div><h1>Claims</h1><p class="muted">Oldest first, so the longest wait is at the top.</p></div>
      </div>
      <div class="views">
        @for (item of views; track item.view) {
          <button type="button" [class.on]="view() === item.view" [attr.aria-pressed]="view() === item.view" (click)="view.set(item.view)">{{ item.label }}</button>
        }
      </div>
      <section class="card panel">
        <div class="filters">
          <mat-form-field class="search">
            <mat-label>Search</mat-label><app-icon matIconPrefix name="search" />
            <input matInput placeholder="Reference, policy or claimant" [value]="search()" (input)="search.set($any($event.target).value)" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Status</mat-label>
            <mat-select [value]="status()" (valueChange)="status.set($event)">
              <mat-option [value]="null">Any status</mat-option>
              @for (s of statuses; track s) { <mat-option [value]="s">{{ statusLabels[s] }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Type</mat-label>
            <mat-select [value]="type()" (valueChange)="type.set($event)">
              <mat-option [value]="null">Any type</mat-option><mat-option value="MOTOR">Motor</mat-option><mat-option value="PROPERTY">Property</mat-option>
            </mat-select>
          </mat-form-field>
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
        @if (claims.error()) {
          <div class="empty"><h2>We could not load the claims</h2><button mat-stroked-button (click)="claims.reload()">Try again</button></div>
        } @else if (claims.hasValue()) {
          @if (claims.value().total) {
            <div class="scroll">
              <table mat-table [dataSource]="claims.value().items">
                <ng-container matColumnDef="claim">
                  <th mat-header-cell *matHeaderCellDef>Claim</th>
                  <td mat-cell *matCellDef="let c"><div class="id"><app-icon [name]="c.type === 'MOTOR' ? 'car' : 'home'" />
                    <span><a [routerLink]="['/staff/claims', c.id]" (click)="$event.stopPropagation()">{{ c.reference }}</a><small>{{ typeOf(c) }}{{ isManager ? ', ' + marketOf(c) : '' }}</small></span></div></td>
                </ng-container>
                <ng-container matColumnDef="claimant"><th mat-header-cell *matHeaderCellDef>Claimant</th><td mat-cell *matCellDef="let c">{{ c.claimantName }}</td></ng-container>
                <ng-container matColumnDef="status"><th mat-header-cell *matHeaderCellDef>Status</th><td mat-cell *matCellDef="let c"><app-status [status]="c.status" /></td></ng-container>
                <ng-container matColumnDef="officer"><th mat-header-cell *matHeaderCellDef>Officer</th><td mat-cell *matCellDef="let c"><span [class.muted]="!c.officerName">{{ c.officerName ?? 'Unassigned' }}</span></td></ng-container>
                <ng-container matColumnDef="amount"><th mat-header-cell *matHeaderCellDef class="right">Claimed</th><td mat-cell *matCellDef="let c" class="right num">{{ c.claimedAmount | money: c.currency }}</td></ng-container>
                <ng-container matColumnDef="age"><th mat-header-cell *matHeaderCellDef class="right">Age</th><td mat-cell *matCellDef="let c" class="right num"><span [class.late]="isLate(c)">{{ age(c) }}</span></td></ng-container>
                <tr mat-header-row *matHeaderRowDef="columns"></tr>
                <tr mat-row *matRowDef="let row; columns: columns" (click)="open(row)"></tr>
              </table>
            </div>
          } @else {
            <div class="empty"><h2>{{ view() === 'UNASSIGNED' ? 'Nothing is waiting' : 'No claims found' }}</h2><p>{{ view() === 'UNASSIGNED' ? 'Every claim that matches has an officer.' : 'Try a different view or clear the filters.' }}</p></div>
          }
          <mat-paginator [length]="claims.value().total" [pageIndex]="page()" [pageSize]="size" [hidePageSize]="true" (page)="page.set($event.pageIndex)" />
        }
      </section>
    </div>
  `,
  styles: `
    .views { display: inline-flex; gap: 4px; margin-bottom: 16px; padding: 4px; border-radius: 12px; background: #dfe8ea; }
    .views button { padding: 9px 18px; border: 0; border-radius: 9px; background: none; color: var(--muted); font: 600 0.95rem 'Figtree Variable'; cursor: pointer; }
    .views button.on { background: #fff; color: var(--ink); box-shadow: 0 1px 3px #0b354033; }
    .panel { padding: 18px 0 0; overflow: hidden; min-height: 420px; }
    .filters { display: flex; flex-wrap: wrap; gap: 12px; padding: 0 20px 14px; }
    .filters mat-form-field { flex: 1 1 150px; }
    .filters .search { flex: 3 1 260px; }
    .search app-icon { padding: 0 10px; color: var(--muted); }
    .scroll { overflow-x: auto; }
    table { width: 100%; min-width: 820px; }
    tr.mat-mdc-row { height: 64px; cursor: pointer; }
    tr.mat-mdc-row:hover { background: #f4f9fa; }
    th { color: var(--muted); }
    .right { text-align: right; }
    .id { display: flex; align-items: center; gap: 14px; color: var(--petrol); }
    .id span { display: grid; line-height: 1.35; }
    .id a { font-weight: 650; text-decoration: none; }
    .id small { color: var(--muted); }
    .late { padding: 3px 9px; border-radius: 99px; background: var(--signal-soft); color: #7a5200; font-weight: 650; }
  `,
})
export class Queue {
  private readonly router = inject(Router);
  protected readonly isManager = inject(Auth).user()?.role === 'MANAGER';
  protected readonly views: { view: View; label: string }[] = this.isManager
    ? [{ view: 'ANY', label: 'All claims' }, { view: 'UNASSIGNED', label: 'Unassigned' }]
    : [{ view: 'UNASSIGNED', label: 'Unassigned' }, { view: 'MINE', label: 'Assigned to me' }, { view: 'ANY', label: 'Whole team' }];
  protected readonly columns = ['claim', 'claimant', 'status', 'officer', 'amount', 'age'];
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly statuses = Object.keys(STATUS_LABELS) as ClaimStatus[];
  protected readonly markets = MARKETS;
  protected readonly marketCodes = Object.keys(MARKETS) as Market[];
  protected readonly size = 10;

  protected readonly view = signal<View>(this.views[0].view);
  protected readonly status = signal<ClaimStatus | null>(null);
  protected readonly type = signal<ClaimType | null>(null);
  protected readonly market = signal<Market | null>(null);
  protected readonly search = signal('');
  private readonly term = toSignal(toObservable(this.search).pipe(debounceTime(300)), { initialValue: '' });
  private readonly filters = computed(() => {
    const params: Record<string, string> = { assignment: this.view() };
    const status = this.status(), type = this.type(), market = this.market(), term = this.term();
    if (status) params['status'] = status;
    if (type) params['type'] = type;
    if (market) params['market'] = market;
    if (term) params['search'] = term;
    return params;
  });
  /** Any change of filter goes back to the first page. */
  protected readonly page = linkedSignal({ source: this.filters, computation: () => 0 });
  protected readonly claims = httpResource<ClaimPage>(() => ({
    url: '/api/claims', params: { ...this.filters(), page: this.page(), size: this.size },
  }));

  constructor() {
    interval(15_000).pipe(takeUntilDestroyed()).subscribe(() => this.claims.reload());
  }

  protected typeOf = (c: ClaimSummary) => TYPE_LABELS[c.type];
  protected marketOf = (c: ClaimSummary) => MARKETS[c.market];
  protected isLate = (c: ClaimSummary) => OPEN.includes(c.status) && daysSince(c.submittedAt) >= 7;
  protected age(c: ClaimSummary) {
    const days = daysSince(c.submittedAt);
    return days === 0 ? 'Today' : days === 1 ? '1 day' : `${days} days`;
  }
  protected open(claim: ClaimSummary) {
    this.router.navigate(['/staff/claims', claim.id]);
  }
}
