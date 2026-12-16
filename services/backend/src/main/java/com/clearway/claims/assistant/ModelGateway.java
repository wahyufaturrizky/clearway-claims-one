package com.clearway.claims.assistant;

import com.clearway.claims.assistant.AssistantSettings.Endpoint;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;

/**
 * The only class that talks to language models. Ollama and most hosted providers accept the same request format, so
 * changing model is configuration. When one fails, the next takes over and the failing one rests for a minute.
 */
@Component
class ModelGateway {

    private static final Logger log = LoggerFactory.getLogger(ModelGateway.class);
    private static final Duration REST = Duration.ofMinutes(1);

    /** `message` goes back into the conversation as it is when the model asked for tools. */
    record Reply(String provider, String model, JsonNode message, int inputTokens, int outputTokens) {
    }

    private record Check(boolean reachable, Instant at) {
    }

    private final AssistantSettings settings;
    private final RestClient http;
    private final RestClient quick;
    private final Map<String, Instant> restingUntil = new ConcurrentHashMap<>();
    private final Map<String, Check> checks = new ConcurrentHashMap<>();

    ModelGateway(AssistantSettings settings) {
        this.settings = settings;
        this.http = client(60);
        this.quick = client(5);
    }

    private static RestClient client(int readSeconds) {
        var requests = new SimpleClientHttpRequestFactory();
        requests.setConnectTimeout(Duration.ofSeconds(2));
        requests.setReadTimeout(Duration.ofSeconds(readSeconds));
        return RestClient.builder().requestFactory(requests).build();
    }

    /** Empty when no model could answer. The caller must be able to help without one. */
    Optional<Reply> chat(List<Object> messages, List<Object> tools) {
        for (Endpoint endpoint : settings.models()) {
            if (isResting(endpoint)) {
                continue;
            }
            try {
                var body = new HashMap<String, Object>(Map.of("model", endpoint.model(),
                        "messages", messages, "temperature", 0, "max_tokens", 400));
                if (!tools.isEmpty()) {
                    body.put("tools", tools);
                }
                JsonNode answer = post(http, endpoint, "/chat/completions", body);
                JsonNode message = answer.at("/choices/0/message");
                if (message.isMissingNode()) {
                    throw new IllegalStateException("no message in the response");
                }
                return Optional.of(new Reply(endpoint.name(), endpoint.model(), message,
                        answer.at("/usage/prompt_tokens").asInt(0), answer.at("/usage/completion_tokens").asInt(0)));
            } catch (RestClientException | JacksonException | IllegalStateException e) {
                rest(endpoint, e);
            }
        }
        return Optional.empty();
    }

    /** Empty when embeddings are off or unavailable. Search then uses words only. */
    Optional<List<float[]>> embed(List<String> texts) {
        Endpoint endpoint = settings.embeddings();
        if (endpoint == null || !endpoint.isOn() || isResting(endpoint)) {
            return Optional.empty();
        }
        try {
            JsonNode answer = post(http, endpoint, "/embeddings", Map.of("model", endpoint.model(), "input", texts));
            List<float[]> vectors = answer.path("data").valueStream().map(row -> {
                var vector = new float[row.path("embedding").size()];
                for (int i = 0; i < vector.length; i++) {
                    vector[i] = row.path("embedding").get(i).floatValue();
                }
                return vector;
            }).toList();
            if (vectors.size() != texts.size()) {
                throw new IllegalStateException("expected " + texts.size() + " vectors, got " + vectors.size());
            }
            return Optional.of(vectors);
        } catch (RestClientException | JacksonException | IllegalStateException e) {
            rest(endpoint, e);
            return Optional.empty();
        }
    }

    /** The model that would answer next, so the screen can say honestly what it is talking to. */
    Optional<Endpoint> current() {
        return settings.models().stream().filter(endpoint -> !isResting(endpoint) && isReachable(endpoint))
                .findFirst();
    }

    private boolean isReachable(Endpoint endpoint) {
        var last = checks.get(endpoint.name());
        if (last == null || last.at().plus(REST).isBefore(Instant.now())) {
            boolean reachable;
            try {
                quick.get().uri(endpoint.url() + "/models").headers(headers -> authorize(headers, endpoint)).retrieve()
                        .toBodilessEntity();
                reachable = true;
            } catch (RestClientException e) {
                reachable = false;
            }
            last = new Check(reachable, Instant.now());
            checks.put(endpoint.name(), last);
        }
        return last.reachable();
    }

    private JsonNode post(RestClient client, Endpoint endpoint, String path, Object body) {
        JsonNode answer = client.post().uri(endpoint.url() + path).contentType(MediaType.APPLICATION_JSON)
                .headers(headers -> authorize(headers, endpoint)).body(body).retrieve().body(JsonNode.class);
        if (answer == null) {
            throw new IllegalStateException("empty response");
        }
        return answer;
    }

    private static void authorize(HttpHeaders headers, Endpoint endpoint) {
        if (endpoint.apiKey() != null && !endpoint.apiKey().isBlank()) {
            headers.setBearerAuth(endpoint.apiKey());
        }
    }

    private boolean isResting(Endpoint endpoint) {
        var until = restingUntil.get(endpoint.name());
        return until != null && until.isAfter(Instant.now());
    }

    private void rest(Endpoint endpoint, Exception e) {
        // The class only: a provider's error text can repeat the question.
        log.warn("Model '{}' failed ({}). Not using it for {} seconds.", endpoint.name(),
                e.getClass().getSimpleName(), REST.toSeconds());
        restingUntil.put(endpoint.name(), Instant.now().plus(REST));
    }
}
