package com.clearway.claims.claim;

import com.clearway.claims.identity.AppUser;
import com.clearway.claims.shared.ConflictException;
import com.clearway.claims.shared.InvalidRequestException;
import com.clearway.claims.shared.Market;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Owns the claim lifecycle. Status changes only through these methods, so no caller can skip a rule. */
@Entity
class Claim {

    @Id
    @GeneratedValue
    private UUID id;
    private String reference;
    @Enumerated(EnumType.STRING)
    private ClaimType type;
    @Enumerated(EnumType.STRING)
    private ClaimStatus status;
    @Enumerated(EnumType.STRING)
    private Market market;
    private String currency;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    private AppUser claimant;
    @ManyToOne(fetch = FetchType.LAZY)
    private AppUser officer;
    private String policyNumber;
    private LocalDate incidentDate;
    private String incidentLocation;
    private String description;
    private BigDecimal claimedAmount;
    private BigDecimal reserveAmount;
    private BigDecimal approvedAmount;
    private String decisionNote;
    private String paymentReference;
    private Instant submittedAt;
    private Instant decidedAt;
    private Instant settledAt;
    @Version
    private Long version;
    @OneToMany(mappedBy = "claim", cascade = CascadeType.ALL)
    @OrderBy("requestedAt")
    private List<InformationRequest> informationRequests = new ArrayList<>();

    protected Claim() {
    }

    Claim(String reference, AppUser claimant, ClaimType type, String policyNumber, LocalDate incidentDate,
            String incidentLocation, String description, BigDecimal claimedAmount, Instant now) {
        this.market = claimant.getMarket();
        if (incidentDate.isAfter(LocalDate.ofInstant(now, market.zone()))) {
            throw new InvalidRequestException("The incident date cannot be in the future.");
        }
        this.reference = reference;
        this.claimant = claimant;
        this.currency = market.currency();
        this.type = type;
        this.policyNumber = policyNumber;
        this.incidentDate = incidentDate;
        this.incidentLocation = incidentLocation;
        this.description = description;
        this.claimedAmount = claimedAmount;
        this.status = ClaimStatus.SUBMITTED;
        this.submittedAt = now;
    }

    void pickUp(AppUser byOfficer) {
        requireStatus(ClaimStatus.SUBMITTED, "This claim has already been picked up.");
        this.officer = byOfficer;
        this.status = ClaimStatus.UNDER_REVIEW;
    }

    void requestInformation(String question, Instant now) {
        requireUnderReview();
        informationRequests.add(new InformationRequest(this, question, now));
        this.status = ClaimStatus.INFO_REQUESTED;
    }

    void provideInformation(String answer, Instant now) {
        requireStatus(ClaimStatus.INFO_REQUESTED, "This claim is not waiting for information.");
        informationRequests.stream().filter(request -> request.getAnsweredAt() == null).findFirst()
                .orElseThrow(() -> new ConflictException("This question has already been answered."))
                .answer(answer, now);
        this.status = ClaimStatus.UNDER_REVIEW;
    }

    void setReserve(BigDecimal amount) {
        if (status != ClaimStatus.UNDER_REVIEW && status != ClaimStatus.INFO_REQUESTED) {
            throw new ConflictException("A reserve can only be set while the claim is being assessed.");
        }
        this.reserveAmount = amount;
    }

    void approve(BigDecimal amount, String note, Instant now) {
        requireUnderReview();
        if (amount.compareTo(claimedAmount) > 0) {
            throw new InvalidRequestException("The approved amount cannot exceed the claimed amount.");
        }
        this.approvedAmount = amount;
        this.decisionNote = note;
        this.decidedAt = now;
        this.status = ClaimStatus.APPROVED;
    }

    void reject(String reason, Instant now) {
        requireUnderReview();
        this.decisionNote = reason;
        this.decidedAt = now;
        this.status = ClaimStatus.REJECTED;
    }

    void settle(String payment, Instant now) {
        requireStatus(ClaimStatus.APPROVED, "Only an approved claim can be settled.");
        this.paymentReference = payment;
        this.settledAt = now;
        this.status = ClaimStatus.SETTLED;
    }

    private void requireUnderReview() {
        requireStatus(ClaimStatus.UNDER_REVIEW, "This is only possible while the claim is under review.");
    }

    private void requireStatus(ClaimStatus expected, String message) {
        if (status != expected) {
            throw new ConflictException(message);
        }
    }

    UUID getId() {
        return id;
    }

    String getReference() {
        return reference;
    }

    ClaimType getType() {
        return type;
    }

    ClaimStatus getStatus() {
        return status;
    }

    Market getMarket() {
        return market;
    }

    String getCurrency() {
        return currency;
    }

    AppUser getClaimant() {
        return claimant;
    }

    AppUser getOfficer() {
        return officer;
    }

    String getPolicyNumber() {
        return policyNumber;
    }

    LocalDate getIncidentDate() {
        return incidentDate;
    }

    String getIncidentLocation() {
        return incidentLocation;
    }

    String getDescription() {
        return description;
    }

    BigDecimal getClaimedAmount() {
        return claimedAmount;
    }

    BigDecimal getReserveAmount() {
        return reserveAmount;
    }

    BigDecimal getApprovedAmount() {
        return approvedAmount;
    }

    String getDecisionNote() {
        return decisionNote;
    }

    String getPaymentReference() {
        return paymentReference;
    }

    Instant getSubmittedAt() {
        return submittedAt;
    }

    Instant getDecidedAt() {
        return decidedAt;
    }

    Instant getSettledAt() {
        return settledAt;
    }

    Long getVersion() {
        return version;
    }

    List<InformationRequest> getInformationRequests() {
        return informationRequests;
    }
}
