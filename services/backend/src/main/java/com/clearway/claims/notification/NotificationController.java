package com.clearway.claims.notification;

import com.clearway.claims.identity.CurrentUser;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/notifications")
class NotificationController {

    record NotificationView(UUID id, UUID claimId, String title, String message, OffsetDateTime createdAt,
            OffsetDateTime readAt) {
    }

    private final JdbcClient jdbc;

    NotificationController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    List<NotificationView> latest(@AuthenticationPrincipal Jwt jwt) {
        return jdbc.sql("""
                SELECT id, claim_id, title, message, created_at, read_at FROM notification
                WHERE user_id = ? ORDER BY created_at DESC LIMIT 20""")
                .param(CurrentUser.from(jwt).id()).query(NotificationView.class).list();
    }

    @PostMapping("/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void markAllRead(@AuthenticationPrincipal Jwt jwt) {
        jdbc.sql("UPDATE notification SET read_at = now() WHERE user_id = ? AND read_at IS NULL")
                .param(CurrentUser.from(jwt).id()).update();
    }
}
