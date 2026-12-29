import { Component, computed, inject } from '@angular/core';
import { Auth } from '../../core/auth';
import { MoneyPipe } from '../../core/format';
import { MARKETS, Role } from '../../core/models';

const ROLES: Record<Role, string> = { CLAIMANT: 'Claimant', OFFICER: 'Claims officer', MANAGER: 'Manager' };

@Component({
  selector: 'app-profile',
  imports: [MoneyPipe],
  template: `
    <div class="page">
      <div class="page-head"><h1>Profile details</h1></div>
      @if (user(); as u) {
        <section class="card stack" aria-label="Your details">
          <dl>
            <div><dt>Name</dt><dd>{{ u.name || missing }}</dd></div>
            <div><dt>Email</dt><dd>{{ u.email || missing }}</dd></div>
            <div><dt>Role</dt><dd>{{ roles[u.role] }}</dd></div>
            <div><dt>Market</dt><dd>{{ market() }}</dd></div>
            @if (u.role === 'OFFICER') {
              <div>
                <dt>Approval limit</dt>
                @if (u.approvalLimit === 0) { <dd>All approvals need manager sign-off</dd> }
                @else if (u.approvalLimit && u.currency) { <dd class="num">{{ u.approvalLimit | money: u.currency }}</dd> }
                @else { <dd>{{ missing }}</dd> }
              </div>
            }
          </dl>
          <p class="muted small">Details from when you signed in. Sign in again to see later changes.</p>
        </section>
      }
    </div>
  `,
  styles: `
    dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 18px; }
    dt { color: var(--muted); font-size: 0.875rem; }
    dd { font-weight: 600; overflow-wrap: anywhere; }
  `,
})
export class Profile {
  protected readonly user = inject(Auth).user;
  protected readonly roles = ROLES;
  protected readonly missing = 'Not available';
  protected readonly market = computed(() => {
    const user = this.user();
    if (user?.market) return MARKETS[user.market];
    // Only managers work without a market of their own.
    return user?.role === 'MANAGER' ? 'All markets' : this.missing;
  });
}
