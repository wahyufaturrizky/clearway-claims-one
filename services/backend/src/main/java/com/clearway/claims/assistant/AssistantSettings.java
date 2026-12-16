package com.clearway.claims.assistant;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Models in order of preference. An entry without a URL is switched off. */
@ConfigurationProperties("app.assistant")
record AssistantSettings(List<Endpoint> models, Endpoint embeddings) {

    record Endpoint(String name, String url, String apiKey, String model) {

        boolean isOn() {
            return url != null && !url.isBlank();
        }
    }

    AssistantSettings {
        models = models == null ? List.of() : models.stream().filter(Endpoint::isOn).toList();
    }
}
