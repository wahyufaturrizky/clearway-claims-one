import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ClaimStatus } from '../core/models';
import { Icon } from './icon';

const POSITION: Record<ClaimStatus, number> = {
  SUBMITTED: 0, UNDER_REVIEW: 1, INFO_REQUESTED: 1, AWAITING_SIGN_OFF: 1, APPROVED: 2, REJECTED: 2, SETTLED: 3,
};

/** A claim drawn as a road with stops. Used wherever someone asks "where is this claim?" */
@Component({
  selector: 'app-claim-route',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol [class.waiting]="status() === 'INFO_REQUESTED'" [class.rejected]="status() === 'REJECTED'">
      @for (stop of stops(); track $index) {
        <li [class.done]="$index < position() || finished()" [class.here]="$index === position() && !finished()"
            [attr.aria-current]="$index === position() ? 'step' : null">
          <span class="stop">
            @if (status() === 'REJECTED' && $index === 2) { <app-icon name="close" [size]="14" /> }
            @else if ($index < position() || finished()) { <app-icon name="check" [size]="14" /> }
          </span>
          <span class="label">{{ stop }}</span>
        </li>
      }
    </ol>
  `,
  styles: `
    ol { display: flex; }
    li { position: relative; flex: 1; display: grid; justify-items: center; gap: 8px; font-size: 0.85rem; color: var(--muted); text-align: center; }
    li:not(:first-child)::before { content: ''; position: absolute; top: 9px; right: calc(50% + 14px); width: calc(100% - 28px); height: 8px; border-radius: 4px; background: #dfe7e9; }
    li.done:not(:first-child)::before, li.here:not(:first-child)::before { background: repeating-linear-gradient(90deg, var(--signal) 0 9px, transparent 9px 17px) center / 100% 2px no-repeat, var(--road); }
    .stop { z-index: 1; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; border: 3px solid #cfdadd; background: #fff; color: #fff; }
    .done .stop { background: var(--road); border-color: var(--road); }
    .here .stop { border-color: var(--road); background: var(--signal); box-shadow: 0 0 0 5px color-mix(in srgb, var(--signal) 35%, transparent); }
    .here .label { color: var(--ink); font-weight: 650; }
    .rejected .here .stop { background: #a92b1d; border-color: #a92b1d; box-shadow: none; }
  `,
})
export class ClaimRoute {
  readonly status = input.required<ClaimStatus>();
  readonly forClaimant = input(false);
  protected readonly position = computed(() => POSITION[this.status()]);
  protected readonly finished = computed(() => this.status() === 'SETTLED');
  protected readonly stops = computed(() => {
    const status = this.status();
    const review = status === 'AWAITING_SIGN_OFF' ? 'Waiting for manager' : status !== 'INFO_REQUESTED' ? 'In review' : this.forClaimant() ? 'Needs your reply' : 'Waiting for claimant';
    if (status === 'REJECTED') return ['Submitted', review, 'Not approved'];
    return ['Submitted', review, this.position() >= 2 ? 'Approved' : 'Decision', 'Settled'];
  });
}
