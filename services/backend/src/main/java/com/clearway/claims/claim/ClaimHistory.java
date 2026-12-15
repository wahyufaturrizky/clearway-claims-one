package com.clearway.claims.claim;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import java.time.Instant;
import java.util.UUID;

@Entity
class ClaimHistory {

    @Id
    @GeneratedValue
    private UUID id;
    private UUID claimId;
    @Enumerated(EnumType.STRING)
    private ClaimAction action;
    private String actorName;
    private String detail;
    private Instant occurredAt;

    protected ClaimHistory() {
    }

    ClaimHistory(UUID claimId, ClaimAction action, String actorName, String detail, Instant occurredAt) {
        this.claimId = claimId;
        this.action = action;
        this.actorName = actorName;
        this.detail = detail;
        this.occurredAt = occurredAt;
    }

    ClaimAction getAction() {
        return action;
    }

    String getActorName() {
        return actorName;
    }

    String getDetail() {
        return detail;
    }

    Instant getOccurredAt() {
        return occurredAt;
    }
}
