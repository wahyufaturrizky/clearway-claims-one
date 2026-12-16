package com.clearway.claims.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import com.clearway.claims.assistant.AssistantSettings.Endpoint;
import com.clearway.claims.assistant.EvalCase.Kind;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class AssistantTests {

    private final ModelGateway offline = new ModelGateway(new AssistantSettings(List.of(), null));

    /** The quality gate for search. It needs no model, so it runs on every build. */
    @Test
    void wordSearchFindsTheRightSectionForMostQuestions() {
        var search = new GuideSearch(offline);
        var cases = EvalCase.load().stream().filter(c -> c.kind() == Kind.guide).toList();
        var missed = cases.stream().filter(c -> search.find(c.question(), c.isStaff(), Assistant.PASSAGES).stream()
                .noneMatch(p -> p.section().equals(c.section()))).map(EvalCase::id).toList();
        assertThat(1 - (double) missed.size() / cases.size()).as("missed: %s", missed).isGreaterThanOrEqualTo(0.75);
    }

    @Test
    void staffSectionsNeverReachClaimants() {
        var search = new GuideSearch(offline);
        assertThat(EvalCase.load()).allSatisfy(c -> assertThat(search.find(c.question(), false, 20))
                .noneMatch(GuideSearch.Passage::staffOnly));
    }

    @Test
    void figuresMustComeFromTheEvidence() {
        String evidence = "Claimed SGD 1,200.50 on 2026-01-05, reserve 800.00";
        assertThat(Figures.missingFrom(evidence, "SGD 1200.5 claimed on 5 January 2026. Reserve: 800.")).isEmpty();
        assertThat(Figures.missingFrom(evidence, "1. You will get SGD 1,300.")).containsExactly("1300");
    }

    @Test
    void secondModelTakesOverAndTheFailingOneRests() throws IOException {
        var failures = new AtomicInteger();
        var broken = serve(500, "{}", failures);
        var working = serve(200, "{\"choices\":[{\"message\":{\"content\":\"hello\"}}]}", new AtomicInteger());
        try {
            var gateway = new ModelGateway(new AssistantSettings(
                    List.of(endpoint("a", broken), endpoint("b", working)), null));
            for (int i = 0; i < 3; i++) {
                assertThat(gateway.chat(List.of(Map.of("role", "user", "content", "hi")), List.of()).orElseThrow()
                        .provider()).isEqualTo("b");
            }
            assertThat(failures).hasValue(1);
        } finally {
            broken.stop(0);
            working.stop(0);
        }
    }

    private static Endpoint endpoint(String name, HttpServer server) {
        return new Endpoint(name, "http://localhost:" + server.getAddress().getPort(), null, "test");
    }

    private static HttpServer serve(int status, String body, AtomicInteger calls) throws IOException {
        var server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        server.createContext("/", exchange -> {
            calls.incrementAndGet();
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        return server;
    }
}
