package com.clearway.claims.shared;

import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Stores events in the caller's transaction, so an event exists if and only if its change was saved. */
@Component
public class Outbox {

    record EventStored() {
    }

    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;

    Outbox(JdbcClient jdbc, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.events = events;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void add(UUID eventId, String key, String payload) {
        jdbc.sql("INSERT INTO outbox_event (event_id, event_key, payload) VALUES (?, ?, ?)")
                .params(eventId, key, payload).update();
        events.publishEvent(new EventStored());
    }
}
