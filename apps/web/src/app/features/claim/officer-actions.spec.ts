import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from '../../core/auth';
import { ClaimDetail, ClaimStatus, Role } from '../../core/models';
import { OfficerActions } from './officer-actions';

function render(status: ClaimStatus, officerId: string | null, role: Role, approvalLimit: number | null = null) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: Auth, useValue: { user: signal({ id: 'me', role, approvalLimit }) } }] });
  const fixture = TestBed.createComponent(OfficerActions);
  const summary = { id: '1', status, officerId, officerName: 'Mei Tan', currency: 'SGD', claimedAmount: 100, reserveAmount: null };
  fixture.componentRef.setInput('claim', { summary, version: 1 } as ClaimDetail);
  fixture.detectChanges();
  return fixture;
}

function buttons(status: ClaimStatus, officerId: string | null, role: Role = 'OFFICER'): string[] {
  const fixture = render(status, officerId, role);
  return [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((b) => b.textContent!.trim());
}

/** The claimed amount is 100, and the form starts with it. */
function approveLabel(approvalLimit: number): string {
  const page = render('UNDER_REVIEW', 'me', 'OFFICER', approvalLimit);
  const button = (selector: string, text = '') => [...page.nativeElement.querySelectorAll(selector)].find((b) => b.textContent.includes(text));
  button('.tasks button', 'Approve').click();
  page.detectChanges();
  return button('form button').textContent.trim();
}

describe('OfficerActions', () => {
  it('lets an officer pick up a new claim', () => {
    expect(buttons('SUBMITTED', null)).toEqual(['Pick up claim']);
  });
  it('offers every decision on a claim under review', () => {
    expect(buttons('UNDER_REVIEW', 'me')).toEqual(['Set reserve', 'Ask claimant', 'Approve', 'Reject']);
  });
  it('says an approval above the limit goes to a manager', () => {
    expect(approveLabel(100)).toBe('Approve claim');
    TestBed.resetTestingModule();
    expect(approveLabel(99)).toBe('Send for sign-off');
  });
  it('offers no decision while waiting for the claimant', () => {
    expect(buttons('INFO_REQUESTED', 'me')).toEqual(['Set reserve']);
  });
  it('offers nothing on a claim assigned to someone else', () => {
    expect(buttons('UNDER_REVIEW', 'other')).toEqual([]);
  });
  it('offers nothing to the officer while a manager decides', () => {
    expect(buttons('AWAITING_SIGN_OFF', 'me')).toEqual([]);
  });
  it('lets a manager assign open claims and sign off large approvals, but not decide', () => {
    expect(buttons('SUBMITTED', null, 'MANAGER')).toEqual(['Assign']);
    TestBed.resetTestingModule();
    expect(buttons('AWAITING_SIGN_OFF', 'other', 'MANAGER')).toEqual(['Sign off', 'Send back', 'Reassign']);
    TestBed.resetTestingModule();
    expect(buttons('SETTLED', 'other', 'MANAGER')).toEqual([]);
  });
});
