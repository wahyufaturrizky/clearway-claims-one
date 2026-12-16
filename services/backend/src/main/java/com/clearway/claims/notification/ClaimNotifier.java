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

    private final JdbcClient jdbc;
    private final JsonMapper json;

    ClaimNotifier(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    void handle(String payload) {
        var event = json.readValue(payload, ClaimEvent.class);
        var content = NotificationContent.of(event);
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
}
