package com.clearway.claims.notification;

import com.clearway.claims.claim.ClaimEvent;
import com.clearway.claims.identity.AppUserRepository;
import com.clearway.claims.identity.Role;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.mail.MailSender;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * Emails claimants. It reads the same topic as the in-app notifications but in its own consumer group, so a mail
 * server that is down delays only the emails.
 */
@Component
@ConditionalOnExpression("'${app.messaging.mode}' == 'kafka' and ${app.mail.enabled}")
class ClaimMailer {

    private static final String CONSUMER = "claims-email";

    private final JdbcClient jdbc;
    private final JsonMapper json;
    private final AppUserRepository users;
    private final MailSender mail;
    private final String from;
    private final String link;

    ClaimMailer(JdbcClient jdbc, JsonMapper json, AppUserRepository users, MailSender mail,
            @Value("${app.mail.from}") String from, @Value("${app.mail.link}") String link) {
        this.jdbc = jdbc;
        this.json = json;
        this.users = users;
        this.mail = mail;
        this.from = from;
        this.link = link;
    }

    /**
     * If sending fails the marker is rolled back, so the retry sends it again. A new consumer group starts with new
     * events, because reading the topic from the beginning would email people about old claims.
     */
    @Transactional
    @KafkaListener(topics = "${app.messaging.topic}", groupId = CONSUMER,
            properties = "auto.offset.reset=latest")
    void onClaimEvent(String payload) {
        var event = json.readValue(payload, ClaimEvent.class);
        var content = NotificationContent.of(event);
        if (content == null) {
            return;
        }
        var user = users.findById(content.userId()).orElseThrow();
        if (user.getRole() != Role.CLAIMANT) {
            return;
        }
        int first = jdbc.sql("INSERT INTO processed_event (consumer, event_id) VALUES (?, ?) ON CONFLICT DO NOTHING")
                .params(CONSUMER, event.eventId()).update();
        if (first == 0) {
            return;
        }
        var message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(user.getEmail());
        message.setSubject(content.title() + " (" + event.reference() + ")");
        message.setText("Hello " + user.getFullName() + ",\n\n" + content.message() + "\n\n"
                + link + "/my-claims/" + event.claimId() + "\n\nClearway Claims");
        mail.send(message);
    }
}
