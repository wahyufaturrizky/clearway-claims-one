import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ClaimDetail, ClaimType } from './models';

export interface NewClaim {
  type: ClaimType;
  policyNumber: string;
  incidentDate: string;
  incidentLocation: string;
  description: string;
  claimedAmount: number;
}

@Injectable({ providedIn: 'root' })
export class ClaimsApi {
  private readonly http = inject(HttpClient);

  get(id: string) {
    return this.http.get<ClaimDetail>(`/api/claims/${id}`);
  }
  submit(claim: NewClaim) {
    return this.http.post<ClaimDetail>('/api/claims', claim);
  }
  provideInformation(id: string, answer: string) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/information`, { answer });
  }
  pickUp(id: string, version: number) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/pick-up`, { version });
  }
  requestInformation(id: string, version: number, question: string) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/information-requests`, { version, question });
  }
  setReserve(id: string, version: number, amount: number) {
    return this.http.put<ClaimDetail>(`/api/claims/${id}/reserve`, { version, amount });
  }
  approve(id: string, version: number, amount: number, note: string | null) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/approve`, { version, amount, note });
  }
  reject(id: string, version: number, reason: string) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/reject`, { version, reason });
  }
  settle(id: string, version: number, paymentReference: string) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/settle`, { version, paymentReference });
  }
}
