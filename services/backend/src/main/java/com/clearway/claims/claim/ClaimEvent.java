package com.clearway.claims.claim;

import java.time.Instant;
import java.util.UUID;

/** Published to Kafka. This is a public contract: add fields, do not rename or remove them. */
public record ClaimEvent(UUID eventId, ClaimAction action, UUID claimId, String reference, UUID claimantId,
        UUID officerId, Instant occurredAt) {
}
