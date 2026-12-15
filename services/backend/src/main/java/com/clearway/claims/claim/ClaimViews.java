package com.clearway.claims.claim;

import com.clearway.claims.shared.Market;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;

/** Response shapes. Entities never leave the module. */
final class ClaimViews {

    private ClaimViews() {
    }

    record ClaimSummary(UUID id, String reference, ClaimType type, ClaimStatus status, Market market,
            String currency, String claimantName, UUID officerId, String officerName, LocalDate incidentDate,
            String incidentLocation, BigDecimal claimedAmount, BigDecimal reserveAmount, BigDecimal approvedAmount,
            Instant submittedAt, Instant decidedAt) {

        static ClaimSummary of(Claim claim, boolean forClaimant) {
            var officer = claim.getOfficer();
            return new ClaimSummary(claim.getId(), claim.getReference(), claim.getType(), claim.getStatus(),
                    claim.getMarket(), claim.getCurrency(), claim.getClaimant().getFullName(),
                    officer == null ? null : officer.getId(), officer == null ? null : officer.getFullName(),
                    claim.getIncidentDate(), claim.getIncidentLocation(), claim.getClaimedAmount(),
                    forClaimant ? null : claim.getReserveAmount(), claim.getApprovedAmount(),
                    claim.getSubmittedAt(), claim.getDecidedAt());
        }
    }

    record InformationRequestView(UUID id, String question, String answer, Instant requestedAt,
            Instant answeredAt) {
    }

    record HistoryEntry(ClaimAction action, String actorName, String detail, Instant occurredAt) {
    }

    record ClaimDetail(ClaimSummary summary, String policyNumber, String description, String decisionNote,
            String paymentReference, Instant settledAt, long version,
            List<InformationRequestView> informationRequests, List<HistoryEntry> history) {

        static ClaimDetail of(Claim claim, List<ClaimHistory> history, boolean forClaimant) {
            return new ClaimDetail(ClaimSummary.of(claim, forClaimant), claim.getPolicyNumber(),
                    claim.getDescription(), claim.getDecisionNote(), claim.getPaymentReference(),
                    claim.getSettledAt(), claim.getVersion(),
                    claim.getInformationRequests().stream().map(r -> new InformationRequestView(r.getId(),
                            r.getQuestion(), r.getAnswer(), r.getRequestedAt(), r.getAnsweredAt())).toList(),
                    history.stream().filter(h -> !forClaimant || !h.getAction().isInternal())
                            .map(h -> new HistoryEntry(h.getAction(), h.getActorName(), h.getDetail(),
                                    h.getOccurredAt())).toList());
        }
    }

    record ClaimPage(List<ClaimSummary> items, long total, int page, int size) {

        static ClaimPage of(Page<Claim> page) {
            return new ClaimPage(page.map(claim -> ClaimSummary.of(claim, false)).getContent(),
                    page.getTotalElements(), page.getNumber(), page.getSize());
        }
    }
}
