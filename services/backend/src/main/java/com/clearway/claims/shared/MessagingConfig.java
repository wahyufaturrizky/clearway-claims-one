package com.clearway.claims.shared;

import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.util.backoff.FixedBackOff;

@Configuration
@EnableScheduling
class MessagingConfig {

    @Configuration
    @ConditionalOnProperty(name = "app.messaging.mode", havingValue = "kafka")
    static class Kafka {

        @Bean
        NewTopic claimEvents(@Value("${app.messaging.topic}") String topic) {
            return TopicBuilder.name(topic).partitions(3).replicas(1).build();
        }

        /** Keyed by claim ID, so one claim's events stay in one partition. */
        @Bean
        EventPublisher kafkaPublisher(KafkaTemplate<String, String> kafka,
                @Value("${app.messaging.topic}") String topic) {
            return (key, payload) -> kafka.send(topic, key, payload).get(10, TimeUnit.SECONDS);
        }

        /** After three retries a message goes to the dead-letter topic instead of blocking its partition. */
        @Bean
        DefaultErrorHandler kafkaErrorHandler(KafkaTemplate<String, String> kafka) {
            return new DefaultErrorHandler(new DeadLetterPublishingRecoverer(kafka), new FixedBackOff(1000, 3));
        }
    }
}
