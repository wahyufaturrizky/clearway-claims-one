package com.clearway.claims.shared;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Keeps the technical tables small, and reports how many events are still waiting to be published. */
@Component
class Housekeeping {

    private final JdbcClient jdbc;

    Housekeeping(JdbcClient jdbc, MeterRegistry metrics) {
        this.jdbc = jdbc;
        Gauge.builder("outbox.waiting", this, Housekeeping::waiting)
                .description("Events stored but not yet published. A growing number means Kafka is unreachable.")
                .register(metrics);
    }

    private double waiting() {
        return jdbc.sql("SELECT count(*) FROM outbox_event WHERE published_at IS NULL").query(Long.class).single();
    }

    @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT6H")
    void clean() {
        jdbc.sql("DELETE FROM outbox_event WHERE published_at < now() - interval '7 days'").update();
        jdbc.sql("DELETE FROM rate_event WHERE occurred_at < now() - interval '1 day'").update();
        jdbc.sql("DELETE FROM assistant_run WHERE asked_at < now() - interval '30 days'").update();
        // Longer than Kafka keeps the events, so a late duplicate is still recognised.
        jdbc.sql("DELETE FROM processed_event WHERE processed_at < now() - interval '30 days'").update();
    }
}
