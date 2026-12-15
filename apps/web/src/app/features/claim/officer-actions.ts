import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable } from 'rxjs';
import { Auth } from '../../core/auth';
import { ClaimsApi } from '../../core/claims-api';
import { ClaimDetail } from '../../core/models';

type Task = 'reserve' | 'ask' | 'approve' | 'reject' | 'settle';
export type ClaimCommand = (api: ClaimsApi) => Observable<ClaimDetail>;

/** Offers only what the claim's status allows. The API enforces the same rules. */
@Component({
  selector: 'app-officer-actions',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatButtonModule],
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
            @if (t !== 'reserve') {
              <mat-form-field>
                <mat-label>{{ textLabel(t) }}</mat-label>
                @if (t === 'settle') { <input matInput formControlName="text" maxlength="80" /> }
                @else { <textarea matInput rows="4" formControlName="text" maxlength="2000"></textarea> }
                @if (t !== 'settle') { <mat-hint>The claimant will see this.</mat-hint> }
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
  });

  private readonly isMine = computed(() => this.claim().summary.officerId === this.user?.id);
  protected readonly canPickUp = computed(() => this.claim().summary.status === 'SUBMITTED' && this.user?.role === 'OFFICER');
  protected readonly tasks = computed<{ task: Task; label: string }[]>(() => {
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
  protected readonly heading = computed(() => (this.canPickUp() ? 'Ready for review' : this.tasks().length ? 'Next step' : 'Assignment'));
  protected readonly idleText = computed(() => {
    const { status, officerName } = this.claim().summary;
    if (status === 'SUBMITTED') return 'Waiting for a claims officer to pick it up.';
    if (status === 'SETTLED' || status === 'REJECTED') return `Closed by ${officerName}.`;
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
    const { amount, text } = this.form.controls;
    const decimals = Validators.pattern(/^\d{1,15}(\.\d{1,2})?$/);
    this.form.reset({ amount: task === 'reserve' ? (reserveAmount ?? claimedAmount) : claimedAmount, text: '' });
    amount.setValidators(
      task === 'reserve' ? [Validators.required, Validators.min(0), decimals]
        : task === 'approve' ? [Validators.required, Validators.min(0.01), Validators.max(claimedAmount), decimals] : [],
    );
    text.setValidators(task === 'reserve' || task === 'approve' ? [] : [Validators.required, Validators.pattern(/\S/)]);
    amount.updateValueAndValidity();
    text.updateValueAndValidity();
    this.task.set(task);
  }

  protected textLabel(task: Task): string {
    return { reserve: '', ask: 'Question for the claimant', approve: 'Note (optional)', reject: 'Reason', settle: 'Payment reference' }[task];
  }

  protected submitLabel(task: Task): string {
    return { reserve: 'Save reserve', ask: 'Send question', approve: 'Approve claim', reject: 'Reject claim', settle: 'Mark as settled' }[task];
  }

  protected pickUp() {
    const { summary, version } = this.claim();
    this.act.emit((api) => api.pickUp(summary.id, version));
  }

  protected submit(task: Task) {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const { summary: { id }, version } = this.claim();
    const amount = this.form.value.amount ?? 0;
    const text = this.form.getRawValue().text.trim();
    const commands: Record<Task, ClaimCommand> = {
      reserve: (api) => api.setReserve(id, version, amount),
      ask: (api) => api.requestInformation(id, version, text),
      approve: (api) => api.approve(id, version, amount, text || null),
      reject: (api) => api.reject(id, version, text),
      settle: (api) => api.settle(id, version, text),
    };
    this.act.emit(commands[task]);
  }
}
