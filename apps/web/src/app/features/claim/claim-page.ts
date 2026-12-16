import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Observable, interval } from 'rxjs';
import { Auth } from '../../core/auth';
import { ClaimsApi } from '../../core/claims-api';
import { AgoPipe, DayPipe, MoneyPipe, errorMessage } from '../../core/format';
import { ClaimAction, ClaimDetail, HistoryEntry, TYPE_LABELS } from '../../core/models';
import { AssistantContext } from '../assistant/assistant-context';
import { MAX_PHOTOS, PhotoPicker, PhotoView } from '../../shared/photos';
import { ClaimRoute } from '../../shared/claim-route';
import { Icon } from '../../shared/icon';
import { JourneyScene } from '../../shared/scenes/journey-scene';
import { StatusChip } from '../../shared/status-chip';
import { OfficerActions } from './officer-actions';
import { ReplyForm } from './reply-form';

const ACTIONS: Record<ClaimAction, string> = {
  SUBMITTED: 'submitted the claim', PHOTO_ADDED: 'added a photo', ASSIGNED: 'assigned the claim',
  SIGN_OFF_REQUESTED: 'asked a manager to approve', SENT_BACK: 'sent the claim back', PICKED_UP: 'started the review', INFO_REQUESTED: 'asked a question',
  INFO_PROVIDED: 'answered', RESERVE_SET: 'set the reserve', APPROVED: 'approved the claim',
  REJECTED: 'did not approve the claim', SETTLED: 'recorded the payment',
};

@Component({
  selector: 'app-claim-page',
  imports: [RouterLink, MatButtonModule, ClaimRoute, JourneyScene, Icon, StatusChip, OfficerActions, ReplyForm, PhotoPicker, PhotoView, AgoPipe, DayPipe, MoneyPipe],
  template: `
    <div class="page">
      <a class="back" [routerLink]="isClaimant ? '/my-claims' : '/staff/queue'"><app-icon name="back" [size]="18" />{{ isClaimant ? 'My claims' : 'Claims' }}</a>
      @if (claim(); as c) {
        @let s = c.summary;
        <div class="page-head">
          <div>
            <h1>{{ types[s.type] }} claim</h1>
            <p class="muted">{{ s.reference }}, submitted {{ s.submittedAt | ago }}{{ isClaimant ? '' : ' by ' + s.claimantName }}</p>
          </div>
          <app-status [status]="s.status" [forClaimant]="isClaimant" />
        </div>
        <section class="card route" aria-label="Progress">
          <div class="journey">@defer (on idle) { <app-journey-scene [status]="s.status" /> }</div>
          <app-claim-route [status]="s.status" [forClaimant]="isClaimant" /></section>

        @if (changed()) {
          <div class="changed" role="status">This claim changed while you were looking at it. <button mat-stroked-button (click)="load()">Show latest</button></div>
        }

        <div class="columns">
          <div class="stack">
            @if (isClaimant && s.status === 'INFO_REQUESTED') {
              <app-reply-form [question]="openQuestion()" [busy]="busy()" [error]="error()" (reply)="reply($event)" />
            }
            @if (s.status === 'AWAITING_SIGN_OFF') {
              <section class="card waiting">
                <h2>Waiting for a manager to sign off</h2>
                <p class="amount num">{{ s.proposedAmount | money: s.currency }}</p>
                <p>{{ s.officerName }} proposes this amount. It is above their approval limit.</p>
                @if (c.decisionNote) { <p>{{ c.decisionNote }}</p> }
              </section>
            } @else if (c.decisionNote || s.approvedAmount) {
              <section class="card outcome" [class.no]="s.status === 'REJECTED'">
                <h2>{{ s.status === 'REJECTED' ? 'This claim was not approved' : 'This claim is approved' }}</h2>
                @if (s.approvedAmount) { <p class="amount num">{{ s.approvedAmount | money: s.currency }}</p> }
                @if (c.decisionNote) { <p>{{ c.decisionNote }}</p> }
                @if (c.paymentReference) { <p class="small">Paid {{ c.settledAt! | day }}, reference {{ c.paymentReference }}</p> }
              </section>
            }
            <section class="card stack">
              <h2>Incident</h2>
              <p class="story">{{ c.description }}</p>
              <dl>
                <div><dt>Date</dt><dd>{{ s.incidentDate | day }}</dd></div>
                <div><dt>Location</dt><dd>{{ s.incidentLocation }}</dd></div>
                <div><dt>Policy</dt><dd>{{ c.policyNumber }}</dd></div>
                <div><dt>Claimed</dt><dd class="num">{{ s.claimedAmount | money: s.currency }}</dd></div>
                @if (!isClaimant) {
                  <div><dt>Reserve</dt><dd class="num">{{ s.reserveAmount === null ? 'Not set' : (s.reserveAmount | money: s.currency) }}</dd></div>
                }
                <div><dt>Claims officer</dt><dd>{{ s.officerName ?? 'Not assigned yet' }}</dd></div>
              </dl>
            </section>
            @if (c.photos.length || canAddPhotos()) {
              <section class="card stack">
                <h2>Photos</h2>
                @if (c.photos.length) {
                  <div class="photos">@for (photo of c.photos; track photo.id) { <app-photo [claimId]="s.id" [photo]="photo" /> }</div>
                } @else { <p class="muted">No photos yet. Clear photos of the damage help us decide faster.</p> }
                @if (canAddPhotos()) {
                  <app-photo-picker [(files)]="newPhotos" [room]="maxPhotos - c.photos.length" />
                  @if (newPhotos().length) { <button mat-flat-button class="big" [disabled]="busy()" (click)="sendPhotos()">{{ busy() ? 'Sending…' : 'Send photos' }}</button> }
                }
                @if (photoError()) { <p class="error" role="alert">{{ photoError() }}</p> }
              </section>
            }
            @if (c.informationRequests.length) {
              <section class="card stack">
                <h2>Questions and answers</h2>
                @for (item of c.informationRequests; track item.id) {
                  <div class="qa"><p class="q">{{ item.question }}</p><p class="a" [class.muted]="!item.answer">{{ item.answer ?? 'No answer yet' }}</p></div>
                }
              </section>
            }
          </div>
          <div class="stack">
            @if (!isClaimant) {
              <app-officer-actions [claim]="c" [busy]="busy()" [error]="error()" (act)="run($event)" />
            }
            <section class="card stack">
              <h2>History</h2>
              <ol class="history">
                @for (entry of newestFirst(); track entry.occurredAt + entry.action) {
                  <li>
                    <p><strong>{{ entry.actorName }}</strong> {{ actions[entry.action] }}@if (entry.action === 'RESERVE_SET' || entry.action === 'SIGN_OFF_REQUESTED') { <span class="num">{{ entry.action === 'RESERVE_SET' ? ' to' : '' }} {{ entry.detail | money: s.currency }}</span> }</p>
                    @if (entry.action === 'ASSIGNED' || entry.action === 'SENT_BACK') { <p class="small">{{ entry.detail }}</p> }
                    <p class="muted small">{{ entry.occurredAt | ago }}</p>
                  </li>
                }
              </ol>
            </section>
          </div>
        </div>
      } @else if (loadError()) {
        <div class="card empty"><h2>We could not open this claim</h2><p>{{ loadError() }}</p><button mat-stroked-button (click)="load()">Try again</button></div>
      }
    </div>
  `,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 14px; font-weight: 550; text-decoration: none; }
    .route { margin-bottom: 20px; padding: 0 0 22px; overflow: hidden; }
    .journey { height: 132px; margin-bottom: 18px; background: linear-gradient(#e4f0f2, #f7fafa); }
    .changed { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; padding: 12px 20px; border-radius: 12px; background: var(--signal-soft); }
    .columns { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 20px; align-items: start; }
    .story { max-width: 65ch; font-size: 1.05rem; white-space: pre-line; overflow-wrap: anywhere; }
    dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 18px; padding-top: 18px; border-top: 1px solid var(--line); }
    dt { color: var(--muted); font-size: 0.875rem; }
    dd { font-weight: 600; overflow-wrap: anywhere; }
    .outcome { display: grid; gap: 6px; background: var(--road); border-color: var(--road); color: #fff; }
    .outcome.no { background: #fdf1ef; border-color: #f0c7c0; color: var(--ink); }
    .waiting { display: grid; gap: 6px; background: #f4effd; border-color: #d5c6f2; }
    .waiting .amount { color: #55329a; }
    .photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
    .amount { font: 700 2.2rem/1.2 var(--display); color: var(--signal); letter-spacing: -0.02em; }
    .qa { display: grid; gap: 8px; overflow-wrap: anywhere; }
    .q { font-weight: 600; }
    .a { padding: 12px 16px; border-radius: 4px 14px 14px; background: var(--canvas); white-space: pre-line; }
    .history li { position: relative; padding: 0 0 18px 24px; }
    .history li::before { content: ''; position: absolute; left: 0; top: 7px; width: 10px; height: 10px; border-radius: 50%; background: var(--road); }
    .history li:first-child::before { background: var(--signal); box-shadow: 0 0 0 2px var(--road); }
    .history li:not(:last-child)::after { content: ''; position: absolute; left: 4px; top: 21px; bottom: -5px; border-left: 2px dashed #b9c8cc; }
    .history li:last-child { padding-bottom: 0; }
    @media (max-width: 860px) { .columns { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class ClaimPageView {
  readonly id = input.required<string>();
  private readonly api = inject(ClaimsApi);
  protected readonly isClaimant = inject(Auth).user()?.role === 'CLAIMANT';
  protected readonly types = TYPE_LABELS;
  protected readonly actions = ACTIONS;
  protected readonly claim = signal<ClaimDetail | null>(null);
  protected readonly changed = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly loadError = signal('');
  protected readonly newestFirst = computed<HistoryEntry[]>(() => [...(this.claim()?.history ?? [])].reverse());
  protected readonly openQuestion = computed(() => this.claim()?.informationRequests.find((r) => !r.answer)?.question ?? '');

  protected readonly maxPhotos = MAX_PHOTOS;
  protected readonly newPhotos = signal<File[]>([]);
  protected readonly photoError = signal('');
  protected readonly canAddPhotos = computed(() => {
    const claim = this.claim();
    return this.isClaimant && !!claim && !claim.summary.decidedAt && claim.photos.length < MAX_PHOTOS;
  });

  constructor() {
    const assistant = inject(AssistantContext);
    effect(() => assistant.claim.set(this.claim()?.summary.reference ?? null));
    inject(DestroyRef).onDestroy(() => assistant.claim.set(null));
    effect(() => {
      this.id();
      this.claim.set(null);
      this.load();
    });
    interval(8_000).pipe(takeUntilDestroyed()).subscribe(() => this.check());
  }

  protected load() {
    this.loadError.set('');
    this.api.get(this.id()).subscribe({
      next: (claim) => this.show(claim),
      error: (e) => this.loadError.set(errorMessage(e)),
    });
  }

  /**
   * A claimant's page simply updates. An officer is told instead: swapping the version under a half-written
   * decision would defeat the server's check that they decided on what they saw.
   */
  private check() {
    const shown = this.claim();
    if (!shown || this.busy()) return;
    this.api.get(shown.summary.id).subscribe({
      next: (latest) => {
        if (this.busy() || this.claim() !== shown || latest.version === shown.version) return;
        if (this.isClaimant) this.show(latest);
        else this.changed.set(true);
      },
      error: () => undefined,
    });
  }

  protected sendPhotos() {
    this.busy.set(true);
    this.photoError.set('');
    this.api.addPhotos(this.id(), this.newPhotos()).subscribe({
      next: (claim) => {
        this.busy.set(false);
        this.newPhotos.set([]);
        this.show(claim);
      },
      error: (e) => {
        this.busy.set(false);
        this.photoError.set(errorMessage(e));
        // Some may have arrived before the failure, so start again from what the server has.
        this.newPhotos.set([]);
        this.load();
      },
    });
  }

  protected reply(answer: string) {
    this.run((api) => api.provideInformation(this.id(), answer));
  }

  protected run(action: (api: ClaimsApi) => Observable<ClaimDetail>) {
    this.busy.set(true);
    this.error.set('');
    action(this.api).subscribe({
      next: (claim) => {
        this.busy.set(false);
        this.show(claim);
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  private show(claim: ClaimDetail) {
    this.claim.set(claim);
    this.changed.set(false);
    this.error.set('');
  }
}
