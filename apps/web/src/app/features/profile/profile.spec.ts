import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { User } from '../../core/models';

const TOKEN = 'made-up-token';
const CLAIMANT: User = {
  id: 'made-up-id', name: 'Test User', email: 'test.user@example.com', role: 'CLAIMANT',
  market: 'SG', currency: 'SGD', approvalLimit: null,
};
const OFFICER: User = { ...CLAIMANT, role: 'OFFICER', approvalLimit: 5000 };
const MANAGER: User = { ...CLAIMANT, role: 'MANAGER', market: null, currency: null };

/** Uses the real routes, guards and session, so only the API is missing. */
async function open(url: string, user: User | null, expiresIn = 60_000) {
  if (user) {
    const expiresAt = new Date(Date.now() + expiresIn).toISOString();
    sessionStorage.setItem('clearway.session', JSON.stringify({ token: TOKEN, expiresAt, user }));
  }
  TestBed.configureTestingModule({
    providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    deferBlockBehavior: DeferBlockBehavior.Manual,
  });
  const harness = await RouterTestingHarness.create(url);
  return { harness, page: harness.fixture.nativeElement as HTMLElement, url: () => TestBed.inject(Router).url };
}

/** The rows on the profile page, by label. */
async function details(user: User) {
  const { page } = await open('/profile', user);
  // Read by screen readers, so a missing value must not show up here either.
  expect(page.querySelector('header .who')?.getAttribute('aria-label')).not.toMatch(/null|undefined/);
  expect(page.querySelector('h1')?.textContent).toBe('Profile details');
  const rows = [...page.querySelectorAll('main dl > div')];
  return Object.fromEntries(rows.map((row) => [row.querySelector('dt')!.textContent!.trim(), row.querySelector('dd')!.textContent!.trim()]));
}

describe('Profile', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  it('opens from the name in the header', async () => {
    const { harness, page, url } = await open('/profile', CLAIMANT);
    await harness.navigateByUrl('/my-claims');
    // A link with an address also works by keyboard.
    const link = page.querySelector<HTMLAnchorElement>('header a[href="/profile"]');
    expect(link).not.toBeNull();
    expect(link!.textContent).toContain('Test User');
    link!.click();
    await vi.waitFor(() => expect(url()).toBe('/profile'));
  });
  it('shows a claimant their name, email, role and market, without a limit', async () => {
    expect(await details(CLAIMANT)).toEqual({
      Name: 'Test User', Email: 'test.user@example.com', Role: 'Claimant', Market: 'Singapore',
    });
  });
  it('shows an officer their limit in the currency of their market', async () => {
    const rows = await details({ ...OFFICER, market: 'HK', currency: 'HKD' });
    expect(rows['Role']).toBe('Claims officer');
    expect(rows['Approval limit']?.replace(/\s/g, ' ')).toBe('HKD 5,000');
  });
  it('shows a manager all markets, without a limit', async () => {
    expect(await details(MANAGER)).toEqual({
      Name: 'Test User', Email: 'test.user@example.com', Role: 'Manager', Market: 'All markets',
    });
  });
  it('explains a limit of zero', async () => {
    expect((await details({ ...OFFICER, approvalLimit: 0 }))['Approval limit']).toBe('All approvals need manager sign-off');
  });
  it('says when a value is missing', async () => {
    const rows = await details({ ...OFFICER, name: undefined, email: undefined, market: null, currency: null, approvalLimit: null } as unknown as User);
    expect(rows).toEqual({
      Name: 'Not available', Email: 'Not available', Role: 'Claims officer', Market: 'Not available', 'Approval limit': 'Not available',
    });
  });
  it('never shows the session token or the internal ID', async () => {
    const { page } = await open('/profile', OFFICER);
    expect(page.querySelector('h1')?.textContent).toBe('Profile details');
    expect(page.innerHTML).not.toContain(TOKEN);
    expect(page.innerHTML).not.toContain(OFFICER.id);
  });
  it('sends a signed-out visitor to sign-in', async () => {
    expect((await open('/profile', null)).url()).toBe('/login');
  });
  it('sends an expired session to sign-in', async () => {
    expect((await open('/profile', OFFICER, -1000)).url()).toBe('/login');
  });
});
