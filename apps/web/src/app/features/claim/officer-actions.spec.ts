import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from '../../core/auth';
import { ClaimDetail, ClaimStatus, Role } from '../../core/models';
import { OfficerActions } from './officer-actions';

function buttons(status: ClaimStatus, officerId: string | null, role: Role = 'OFFICER'): string[] {
  TestBed.configureTestingModule({ providers: [{ provide: Auth, useValue: { user: signal({ id: 'me', role }) } }] });
  const fixture = TestBed.createComponent(OfficerActions);
  const summary = { id: '1', status, officerId, officerName: 'Mei Tan', currency: 'SGD', claimedAmount: 100, reserveAmount: null };
  fixture.componentRef.setInput('claim', { summary, version: 1 } as ClaimDetail);
  fixture.detectChanges();
  return [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((b) => b.textContent!.trim());
}

describe('OfficerActions', () => {
  it('lets an officer pick up a new claim', () => {
    expect(buttons('SUBMITTED', null)).toEqual(['Pick up claim']);
  });
  it('offers every decision on a claim under review', () => {
    expect(buttons('UNDER_REVIEW', 'me')).toEqual(['Set reserve', 'Ask claimant', 'Approve', 'Reject']);
  });
  it('offers no decision while waiting for the claimant', () => {
    expect(buttons('INFO_REQUESTED', 'me')).toEqual(['Set reserve']);
  });
  it('offers nothing on a claim assigned to someone else', () => {
    expect(buttons('UNDER_REVIEW', 'other')).toEqual([]);
  });
  it('offers nothing to managers', () => {
    expect(buttons('SUBMITTED', null, 'MANAGER')).toEqual([]);
  });
});
