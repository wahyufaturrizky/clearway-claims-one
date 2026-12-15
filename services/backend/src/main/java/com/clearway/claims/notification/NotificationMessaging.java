package com.clearway.claims.notification;

import com.clearway.claims.shared.EventPublisher;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.annotation.KafkaListener;

@Configuration
class NotificationMessaging {

    @Configuration
    @ConditionalOnProperty(name = "app.messaging.mode", havingValue = "kafka")
    static class FromKafka {

        private final ClaimNotifier notifier;

        FromKafka(ClaimNotifier notifier) {
            this.notifier = notifier;
        }

        @KafkaListener(topics = "${app.messaging.topic}")
        void onClaimEvent(String payload) {
            notifier.handle(payload);
        }
    }

    /** Skips the broker on hosts that cannot run one. The outbox still guarantees delivery. */
    @Bean
    @ConditionalOnProperty(name = "app.messaging.mode", havingValue = "direct")
    EventPublisher directPublisher(ClaimNotifier notifier) {
        return (key, payload) -> notifier.handle(payload);
    }
}
