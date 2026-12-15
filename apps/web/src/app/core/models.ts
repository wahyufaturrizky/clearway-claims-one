/** Mirrors the backend's response records. The backend owns this contract. */
export type Role = 'CLAIMANT' | 'OFFICER' | 'MANAGER';
export type Market = 'SG' | 'HK' | 'AU' | 'ID' | 'TH' | 'MY';
export type ClaimType = 'MOTOR' | 'PROPERTY';
export type ClaimStatus = 'SUBMITTED' | 'UNDER_REVIEW' | 'INFO_REQUESTED' | 'APPROVED' | 'REJECTED' | 'SETTLED';
export type ClaimAction =
  | 'SUBMITTED' | 'PICKED_UP' | 'INFO_REQUESTED' | 'INFO_PROVIDED'
  | 'RESERVE_SET' | 'APPROVED' | 'REJECTED' | 'SETTLED';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  market: Market | null;
  currency: string | null;
}

export interface Session {
  token: string;
  expiresAt: string;
  user: User;
}

export interface ClaimSummary {
  id: string;
  reference: string;
  type: ClaimType;
  status: ClaimStatus;
  market: Market;
  currency: string;
  claimantName: string;
  officerId: string | null;
  officerName: string | null;
  incidentDate: string;
  incidentLocation: string;
  claimedAmount: number;
  reserveAmount: number | null;
  approvedAmount: number | null;
  submittedAt: string;
  decidedAt: string | null;
}

export interface InformationRequest {
  id: string;
  question: string;
  answer: string | null;
  requestedAt: string;
  answeredAt: string | null;
}

export interface HistoryEntry {
  action: ClaimAction;
  actorName: string;
  detail: string | null;
  occurredAt: string;
}

export interface ClaimDetail {
  summary: ClaimSummary;
  policyNumber: string;
  description: string;
  decisionNote: string | null;
  paymentReference: string | null;
  settledAt: string | null;
  version: number;
  informationRequests: InformationRequest[];
  history: HistoryEntry[];
}

export interface ClaimPage {
  items: ClaimSummary[];
  total: number;
  page: number;
  size: number;
}

export interface AppNotification {
  id: string;
  claimId: string;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
}

export interface StatusCount {
  status: ClaimStatus;
  count: number;
}

export interface OfficerWorkload {
  officerId: string;
  officerName: string;
  market: Market;
  underReview: number;
  waitingForClaimant: number;
  awaitingSettlement: number;
  decidedLast30Days: number;
  averageDaysToDecision: number | null;
  oldestOpenSince: string | null;
}

export interface Exposure {
  market: Market;
  currency: string;
  reserved: number;
  approvedUnpaid: number;
  total: number;
  openClaims: number;
  claimsWithoutReserve: number;
}

export const MARKETS: Record<Market, string> = {
  SG: 'Singapore', HK: 'Hong Kong', AU: 'Australia', ID: 'Indonesia', TH: 'Thailand', MY: 'Malaysia',
};

export const STATUS_LABELS: Record<ClaimStatus, string> = {
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'In review',
  INFO_REQUESTED: 'Waiting for claimant',
  APPROVED: 'Approved',
  REJECTED: 'Not approved',
  SETTLED: 'Settled',
};

export const TYPE_LABELS: Record<ClaimType, string> = { MOTOR: 'Motor', PROPERTY: 'Property' };
