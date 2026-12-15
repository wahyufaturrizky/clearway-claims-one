package com.clearway.claims.notification;

import com.clearway.claims.claim.ClaimEvent;
import java.sql.Timestamp;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Turns a claim event into a notification. Safe to call twice with the same event. */
@Component
class ClaimNotifier {

    private record Content(UUID userId, String title, String message) {
    }

    private final JdbcClient jdbc;
    private final JsonMapper json;

    ClaimNotifier(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    void handle(String payload) {
        var event = json.readValue(payload, ClaimEvent.class);
        Content content = contentFor(event);
        if (content == null) {
            return;
        }
        jdbc.sql("""
                INSERT INTO notification (id, event_id, user_id, claim_id, title, message, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (event_id) DO NOTHING""")
                .params(UUID.randomUUID(), event.eventId(), content.userId(), event.claimId(), content.title(),
                        content.message(), Timestamp.from(event.occurredAt()))
                .update();
    }

    private static Content contentFor(ClaimEvent event) {
        UUID claimant = event.claimantId();
        String ref = event.reference();
        return switch (event.action()) {
            case SUBMITTED -> new Content(claimant, "We received your claim",
                    ref + " is in the queue for a claims officer.");
            case PICKED_UP -> new Content(claimant, "Your claim is being reviewed",
                    "A claims officer has started reviewing " + ref + ".");
            case INFO_REQUESTED -> new Content(claimant, "We need more information",
                    "Please answer the question on " + ref + " so we can continue.");
            case INFO_PROVIDED -> new Content(event.officerId(), "The claimant replied",
                    ref + " is ready for you to continue.");
            case APPROVED -> new Content(claimant, "Your claim is approved",
                    "Open " + ref + " to see the approved amount.");
            case REJECTED -> new Content(claimant, "A decision was made on your claim",
                    "We could not approve " + ref + ". Open it to see why.");
            case SETTLED -> new Content(claimant, "Your claim is settled", "Payment for " + ref + " is recorded.");
            case RESERVE_SET -> null;
        };
    }
}
