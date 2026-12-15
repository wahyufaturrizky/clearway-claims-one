package com.clearway.claims.shared;

/** Delivers one event, or throws so the relay tries again. */
public interface EventPublisher {
    void publish(String key, String payload) throws Exception;
}
