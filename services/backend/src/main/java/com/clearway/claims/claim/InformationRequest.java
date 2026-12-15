package com.clearway.claims.claim;

import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.ManyToOne;
import java.time.Instant;
import java.util.UUID;

@Entity
class InformationRequest {

    @Id
    @GeneratedValue
    private UUID id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    private Claim claim;
    private String question;
    private String answer;
    private Instant requestedAt;
    private Instant answeredAt;

    protected InformationRequest() {
    }

    InformationRequest(Claim claim, String question, Instant now) {
        this.claim = claim;
        this.question = question;
        this.requestedAt = now;
    }

    void answer(String text, Instant now) {
        this.answer = text;
        this.answeredAt = now;
    }

    UUID getId() {
        return id;
    }

    String getQuestion() {
        return question;
    }

    String getAnswer() {
        return answer;
    }

    Instant getRequestedAt() {
        return requestedAt;
    }

    Instant getAnsweredAt() {
        return answeredAt;
    }
}
