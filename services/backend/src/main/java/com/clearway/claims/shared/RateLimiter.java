package com.clearway.claims.shared;

import java.time.Duration;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Counts events per bucket in the database, so a limit holds across every running instance. */
@Component
public class RateLimiter {

    private final JdbcClient jdbc;

    RateLimiter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public long count(String bucket, Duration window) {
        return jdbc.sql("""
                SELECT count(*) FROM rate_event
                WHERE bucket = ? AND occurred_at > now() - make_interval(secs => ?)""")
                .params(bucket, window.toSeconds()).query(Long.class).single();
    }

    public void record(String bucket) {
        jdbc.sql("INSERT INTO rate_event (bucket) VALUES (?)").param(bucket).update();
    }
}
