package com.clearway.claims.claim;

import com.clearway.claims.identity.AppUser;
import com.clearway.claims.identity.Role;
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

    static final int MAX_PHOTOS = 6;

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
    private BigDecimal proposedAmount;
    private BigDecimal approvedAmount;
    private int photoCount;
    private UUID submissionKey;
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
            String incidentLocation, String description, BigDecimal claimedAmount, UUID submissionKey, Instant now) {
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
        this.submissionKey = submissionKey;
        this.status = ClaimStatus.SUBMITTED;
        this.submittedAt = now;
    }

    void pickUp(AppUser byOfficer) {
        requireStatus(ClaimStatus.SUBMITTED, "This claim has already been picked up.");
        this.officer = byOfficer;
        this.status = ClaimStatus.UNDER_REVIEW;
    }

    /** A manager gives the claim to an officer, whether or not somebody already has it. */
    void assignTo(AppUser newOfficer) {
        if (isClosed()) {
            throw new ConflictException("A closed claim cannot be reassigned.");
        }
        if (newOfficer.getRole() != Role.OFFICER || newOfficer.getMarket() != market) {
            throw new InvalidRequestException("Choose a claims officer from the claim's market.");
        }
        if (newOfficer.equals(officer)) {
            throw new InvalidRequestException("This officer already has the claim.");
        }
        this.officer = newOfficer;
        if (status == ClaimStatus.SUBMITTED) {
            this.status = ClaimStatus.UNDER_REVIEW;
        }
    }

    /** Counting photos here also raises the version, so an officer cannot decide without seeing new evidence. */
    void addPhoto() {
        if (decidedAt != null) {
            throw new ConflictException("Photos cannot be added after a decision.");
        }
        if (photoCount >= MAX_PHOTOS) {
            throw new ConflictException("A claim can have at most " + MAX_PHOTOS + " photos.");
        }
        photoCount++;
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
        if (status != ClaimStatus.UNDER_REVIEW
                && status != ClaimStatus.INFO_REQUESTED) {
            throw new ConflictException("A reserve can only be set while the claim is being assessed.");
        }
        this.reserveAmount = amount;
    }

    /** Approves the claim, or asks a manager to sign off when the amount is above the officer's own limit. */
    void approve(BigDecimal amount, String note, Instant now) {
        requireUnderReview();
        if (amount.compareTo(claimedAmount) > 0) {
            throw new InvalidRequestException("The approved amount cannot exceed the claimed amount.");
        }
        this.decisionNote = note;
        if (amount.compareTo(officer.getApprovalLimit()) > 0) {
            this.proposedAmount = amount;
            this.status = ClaimStatus.AWAITING_SIGN_OFF;
            return;
        }
        this.approvedAmount = amount;
        this.decidedAt = now;
        this.status = ClaimStatus.APPROVED;
    }

    void signOff(Instant now) {
        requireAwaitingSignOff();
        this.approvedAmount = proposedAmount;
        this.proposedAmount = null;
        this.decidedAt = now;
        this.status = ClaimStatus.APPROVED;
    }

    void sendBack() {
        requireAwaitingSignOff();
        this.proposedAmount = null;
        this.decisionNote = null;
        this.status = ClaimStatus.UNDER_REVIEW;
    }

    private void requireAwaitingSignOff() {
        requireStatus(ClaimStatus.AWAITING_SIGN_OFF, "This claim is not waiting for a manager.");
    }

    private boolean isClosed() {
        return status == ClaimStatus.REJECTED || status == ClaimStatus.SETTLED;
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

    BigDecimal getProposedAmount() {
        return proposedAmount;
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
