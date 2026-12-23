package com.clearway.claims.shared;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Moves stored events to the publisher in order. Delivery is at least once. */
@Component
public class OutboxRelay {

    private static final Logger log = LoggerFactory.getLogger(OutboxRelay.class);
    private static final long LOCK_ID = 7_261_001L;

    private record Row(long sequence, String eventKey, String payload) {
    }

    private final JdbcClient jdbc;
    private final EventPublisher publisher;
    private final TransactionTemplate transaction;
    private final boolean direct;

    OutboxRelay(JdbcClient jdbc, EventPublisher publisher, PlatformTransactionManager transactions,
            @Value("${app.messaging.mode}") String mode) {
        this.jdbc = jdbc;
        this.publisher = publisher;
        this.transaction = new TransactionTemplate(transactions);
        this.transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.direct = "direct".equals(mode);
    }

    /** Without a broker the host may pause between requests, so deliver before the response is sent. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onEventStored(Outbox.EventStored stored) {
        if (direct) {
            publishPending();
        }
    }

    @Scheduled(fixedDelayString = "${app.messaging.relay-interval}")
    public void publishPending() {
        transaction.executeWithoutResult(status -> {
            // One relay at a time across all instances keeps events for a claim in order. The fixed ID works because
            // PostgreSQL holds the lock, not the JVM: every instance asks the same database for the same number, the
            // losers skip this run, and the lock ends with the transaction even if its instance crashes.
            boolean locked = jdbc.sql("SELECT pg_try_advisory_xact_lock(?)").param(LOCK_ID)
                    .query(Boolean.class).single();
            if (!locked) {
                return;
            }
            var rows = jdbc.sql("""
                    SELECT sequence, event_key, payload FROM outbox_event
                    WHERE published_at IS NULL ORDER BY sequence LIMIT 50""").query(Row.class).list();
            for (Row row : rows) {
                try {
                    publisher.publish(row.eventKey(), row.payload());
                } catch (Exception e) {
                    // Stop here: later events must not overtake this one.
                    log.warn("Event {} not published, will retry: {}", row.sequence(), e.toString());
                    return;
                }
                jdbc.sql("UPDATE outbox_event SET published_at = now() WHERE sequence = ?")
                        .param(row.sequence()).update();
            }
        });
    }
}
