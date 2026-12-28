import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Observable } from 'rxjs';
import { Auth } from '../../core/auth';
import { ClaimsApi } from '../../core/claims-api';
import { MoneyPipe } from '../../core/format';
import { ClaimDetail, Officer } from '../../core/models';

type Task = 'reserve' | 'ask' | 'approve' | 'reject' | 'settle' | 'signOff' | 'sendBack' | 'assign';
export type ClaimCommand = (api: ClaimsApi) => Observable<ClaimDetail>;

/** Offers only what the claim's status allows. The API enforces the same rules. */
@Component({
  selector: 'app-officer-actions',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MoneyPipe],
  template: `
    <section class="card stack">
      <h2>{{ heading() }}</h2>
      @if (canPickUp()) {
        <p class="muted">Pick up this claim to assess it. It will be assigned to you.</p>
        <button mat-flat-button class="big" [disabled]="busy()" (click)="pickUp()">Pick up claim</button>
      } @else if (tasks().length) {
        <div class="tasks">
          @for (item of tasks(); track item.task) {
            <button type="button" [class.on]="task() === item.task" [attr.aria-pressed]="task() === item.task" (click)="choose(item.task)">{{ item.label }}</button>
          }
        </div>
        @if (task(); as t) {
          <form class="stack" [formGroup]="form" (ngSubmit)="submit(t)">
            @if (t === 'reserve' || t === 'approve') {
              <mat-form-field>
                <mat-label>{{ t === 'reserve' ? 'Expected cost' : 'Approved amount' }}</mat-label>
                <span matTextPrefix>{{ claim().summary.currency }}&nbsp;</span>
                <input matInput type="number" step="0.01" min="0" formControlName="amount" />
                <mat-error>{{ t === 'approve' ? 'Enter an amount above zero, up to the claimed amount.' : 'Enter zero or more, with at most two decimals.' }}</mat-error>
              </mat-form-field>
            }
            @if (t === 'approve' && needsManager()) {
              <p class="limit">This is above your limit of {{ limit | money: claim().summary.currency }}. A manager will be asked to sign it off.</p>
            }
            @if (t === 'assign') {
              <mat-form-field>
                <mat-label>New officer</mat-label>
                <mat-select formControlName="officer">@for (o of others(); track o.id) { <mat-option [value]="o.id">{{ o.name }}</mat-option> }</mat-select>
                <mat-error>Choose an officer.</mat-error>
              </mat-form-field>
            }
            @if (t === 'signOff') { <p class="muted">The claimant will be told that {{ claim().summary.proposedAmount | money: claim().summary.currency }} is approved.</p> }
            @if (t !== 'reserve' && t !== 'signOff') {
              <mat-form-field>
                <mat-label>{{ textLabel(t) }}</mat-label>
                @if (t === 'settle') { <input matInput formControlName="text" maxlength="80" /> }
                @else { <textarea matInput rows="4" formControlName="text" [attr.maxlength]="t === 'assign' ? 500 : 2000"></textarea> }
                @if (t === 'ask' || t === 'approve' || t === 'reject') { <mat-hint>The claimant will see this.</mat-hint> }
                @if (t === 'sendBack' || t === 'assign') { <mat-hint>Only staff will see this.</mat-hint> }
                <mat-error>This is required.</mat-error>
              </mat-form-field>
            }
            <button mat-flat-button [class.danger]="t === 'reject'" [disabled]="busy()">{{ submitLabel(t) }}</button>
          </form>
        }
      } @else { <p class="muted">{{ idleText() }}</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    </section>
  `,
  styles: `
    .tasks { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .tasks button { padding: 11px 12px; border: 1px solid var(--line); border-radius: 10px; background: #fff; color: var(--ink); font: 600 0.92rem 'Figtree Variable'; cursor: pointer; }
    .tasks button:hover { border-color: var(--petrol); }
    .tasks button.on { border-color: var(--road); background: var(--road); color: #fff; }
    .tasks button:only-child { grid-column: 1 / -1; }
    .limit { padding: 10px 14px; border-radius: 10px; background: var(--signal-soft); font-size: 0.92rem; }
    .danger { --mat-button-filled-container-color: #a92b1d; }
  `,
})
export class OfficerActions {
  readonly claim = input.required<ClaimDetail>();
  readonly busy = input(false);
  readonly error = input('');
  readonly act = output<ClaimCommand>();
  private readonly user = inject(Auth).user();
  protected readonly task = signal<Task | null>(null);
  protected readonly form = new FormGroup({
    amount: new FormControl<number | null>(null),
    text: new FormControl('', { nonNullable: true }),
    officer: new FormControl('', { nonNullable: true }),
  });
  protected readonly limit = this.user?.approvalLimit ?? null;
  private readonly amount = toSignal(this.form.controls.amount.valueChanges, { initialValue: null });
  protected readonly needsManager = computed(() => this.limit !== null && (this.amount() ?? 0) > this.limit);
  private readonly officers = httpResource<Officer[]>(() => this.user?.role === 'MANAGER' ? { url: '/api/claims/officers', params: { market: this.claim().summary.market } } : undefined);
  protected readonly others = computed(() => (this.officers.hasValue() ? this.officers.value() : []).filter((o) => o.id !== this.claim().summary.officerId));

  private readonly isMine = computed(() => this.claim().summary.officerId === this.user?.id);
  protected readonly canPickUp = computed(() => this.claim().summary.status === 'SUBMITTED' && this.user?.role === 'OFFICER');
  protected readonly tasks = computed<{ task: Task; label: string }[]>(() => {
    if (this.user?.role === 'MANAGER') return this.managerTasks();
    if (!this.isMine()) return [];
    const reserve = { task: 'reserve' as const, label: 'Set reserve' };
    switch (this.claim().summary.status) {
      case 'UNDER_REVIEW':
        return [reserve, { task: 'ask', label: 'Ask claimant' }, { task: 'approve', label: 'Approve' }, { task: 'reject', label: 'Reject' }];
      case 'INFO_REQUESTED': return [reserve];
      case 'APPROVED': return [{ task: 'settle', label: 'Record payment' }];
      default: return [];
    }
  });
  private managerTasks(): { task: Task; label: string }[] {
    const { status, officerId } = this.claim().summary;
    const assign = { task: 'assign' as const, label: officerId ? 'Reassign' : 'Assign' };
    if (status === 'REJECTED' || status === 'SETTLED') return [];
    return status === 'AWAITING_SIGN_OFF' ? [{ task: 'signOff', label: 'Sign off' }, { task: 'sendBack', label: 'Send back' }, assign] : [assign];
  }
  protected readonly heading = computed(() => (this.canPickUp() ? 'Ready for review' : this.tasks().length ? 'Next step' : 'Assignment'));
  protected readonly idleText = computed(() => {
    const { status, officerName } = this.claim().summary;
    if (status === 'SUBMITTED') return 'Waiting for a claims officer to pick it up.';
    if (status === 'SETTLED' || status === 'REJECTED') return `Closed by ${officerName}.`;
    if (status === 'AWAITING_SIGN_OFF') return 'Waiting for a manager to sign off the amount.';
    return `${officerName} is handling this claim.`;
  });

  constructor() {
    // A new version means the last action went through, so start the panel again.
    effect(() => {
      this.claim();
      untracked(() => this.task.set(null));
    });
  }

  protected choose(task: Task) {
    const { claimedAmount, reserveAmount } = this.claim().summary;
    const { amount, text, officer } = this.form.controls;
    const decimals = Validators.pattern(/^\d{1,15}(\.\d{1,2})?$/);
    this.form.reset({ amount: task === 'reserve' ? (reserveAmount ?? claimedAmount) : claimedAmount, text: '', officer: '' });
    amount.setValidators(
      task === 'reserve' ? [Validators.required, Validators.min(0), decimals]
        : task === 'approve' ? [Validators.required, Validators.min(0.01), Validators.max(claimedAmount), decimals] : [],
    );
    text.setValidators(task === 'reserve' || task === 'approve' || task === 'signOff' ? [] : [Validators.required, Validators.pattern(/\S/)]);
    officer.setValidators(task === 'assign' ? [Validators.required] : []);
    officer.updateValueAndValidity();
    amount.updateValueAndValidity();
    text.updateValueAndValidity();
    this.task.set(task);
  }

  protected textLabel(task: Task): string {
    return { reserve: '', ask: 'Question for the claimant', approve: 'Note (optional)', reject: 'Reason', settle: 'Payment reference', signOff: '', sendBack: 'What should change?', assign: 'Reason' }[task];
  }

  protected submitLabel(task: Task): string {
    if (task === 'approve' && this.needsManager()) return 'Send for sign-off';
    return { reserve: 'Save reserve', ask: 'Send question', approve: 'Approve claim', reject: 'Reject claim', settle: 'Mark as settled', signOff: 'Sign off', sendBack: 'Send back', assign: 'Assign claim' }[task];
  }

  protected pickUp() {
    const { summary, version } = this.claim();
    this.act.emit((api) => api.pickUp(summary.id, version));
  }

  protected submit(task: Task) {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const { summary: { id }, version } = this.claim();
    const amount = this.form.value.amount ?? 0;
    const { officer } = this.form.getRawValue();
    const text = this.form.getRawValue().text.trim();
    const commands: Record<Task, ClaimCommand> = {
      reserve: (api) => api.setReserve(id, version, amount),
      ask: (api) => api.requestInformation(id, version, text),
      approve: (api) => api.approve(id, version, amount, text || null),
      reject: (api) => api.reject(id, version, text),
      signOff: (api) => api.signOff(id, version),
      sendBack: (api) => api.sendBack(id, version, text),
      assign: (api) => api.assign(id, version, officer, text),
      settle: (api) => api.settle(id, version, text),
    };
    this.act.emit(commands[task]);
  }
}
