import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { concatMap, from, last } from 'rxjs';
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
  /** Sending the same key again returns the first claim instead of creating another. */
  submit(claim: NewClaim, key: string) {
    return this.http.post<ClaimDetail>('/api/claims', claim, { headers: { 'Idempotency-Key': key } });
  }
  addPhoto(id: string, file: File) {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<ClaimDetail>(`/api/claims/${id}/photos`, body);
  }
  /** One at a time, because every photo changes the claim's version. */
  addPhotos(id: string, files: File[]) {
    return from(files).pipe(concatMap((file) => this.addPhoto(id, file)), last());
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
  assign(id: string, version: number, officerId: string, reason: string) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/assign`, { version, officerId, reason });
  }
  signOff(id: string, version: number) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/sign-off`, { version });
  }
  sendBack(id: string, version: number, reason: string) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/send-back`, { version, reason });
  }
  settle(id: string, version: number, paymentReference: string) {
    return this.http.post<ClaimDetail>(`/api/claims/${id}/settle`, { version, paymentReference });
  }
}
