import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ClaimStatus, STATUS_LABELS } from '../core/models';

@Component({
  selector: 'app-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'status()' },
  template: `{{ label() }}`,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 7px; padding: 3px 11px 3px 9px; border-radius: 99px; font-size: 0.82rem; font-weight: 600; white-space: nowrap; background: #e9eef0; color: #3a4d54; }
    :host::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
    :host.UNDER_REVIEW { background: #e0ecfb; color: #1b4f91; }
    :host.INFO_REQUESTED { background: var(--signal-soft); color: #7a5200; }
    :host.AWAITING_SIGN_OFF { background: #ece5fa; color: #55329a; }
    :host.APPROVED { background: #dcf3e4; color: #17653a; }
    :host.REJECTED { background: #fbe4e0; color: #962a1c; }
    :host.SETTLED { background: var(--petrol-soft); color: var(--petrol); }
  `,
})
export class StatusChip {
  readonly status = input.required<ClaimStatus>();
  readonly forClaimant = input(false);
  protected readonly label = computed(() =>
    this.forClaimant() && this.status() === 'INFO_REQUESTED' ? 'Needs your reply' : STATUS_LABELS[this.status()],
  );
}
