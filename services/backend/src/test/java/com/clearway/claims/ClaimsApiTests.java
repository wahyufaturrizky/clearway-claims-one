package com.clearway.claims;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Runs the real application against PostgreSQL and Kafka containers. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ClaimsApiTests {

    private static final String CLAIM = """
            {"type":"MOTOR","policyNumber":"MTR-1","incidentDate":"2026-01-05","incidentLocation":"Singapore",
             "description":"Rear-ended while waiting at a junction.","claimedAmount":1000.00}""";

    record Response(int status, JsonNode body) {
    }

    @Autowired
    MockMvc mvc;
    @Autowired
    JsonMapper json;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    KafkaTemplate<String, String> kafka;

    @Test
    void claimGoesFromSubmissionToSettlementAndNotifiesBothSides() throws Exception {
        String claimant = login("daniel.wong");
        String officer = login("mei.tan");
        String url = submit(claimant);
        ok(officer, "POST", url + "/pick-up", "{\"version\":0}");
        ok(officer, "PUT", url + "/reserve", "{\"version\":1,\"amount\":800}");
        ok(officer, "POST", url + "/information-requests", "{\"version\":2,\"question\":\"Police report?\"}");
        ok(claimant, "POST", url + "/information", "{\"answer\":\"Yes\"}");
        ok(officer, "POST", url + "/approve", "{\"version\":4,\"amount\":750}");
        JsonNode settled = ok(officer, "POST", url + "/settle", "{\"version\":5,\"paymentReference\":\"PAY-1\"}");
        assertThat(settled.at("/summary/status").asString()).isEqualTo("SETTLED");
        assertThat(settled.at("/history")).hasSize(7);

        UUID id = UUID.fromString(url.substring(url.lastIndexOf('/') + 1));
        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> assertThat(notifications(id)).isEqualTo(6));

        // The claimant never sees the reserve, neither as a field nor in the history.
        JsonNode seen = ok(claimant, "GET", url, null);
        assertThat(seen.at("/summary/reserveAmount").isNull()).isTrue();
        assertThat(seen.at("/history").toString()).doesNotContain("RESERVE_SET");
    }

    @Test
    void redeliveredEventCreatesOneNotification() throws Exception {
        String url = submit(login("daniel.wong"));
        UUID id = UUID.fromString(url.substring(url.lastIndexOf('/') + 1));
        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> assertThat(notifications(id)).isEqualTo(1));
        String payload = jdbc.sql("SELECT payload FROM outbox_event WHERE event_key = ?").param(id.toString())
                .query(String.class).single();
        kafka.send("claims.claim-events.v1", id.toString(), payload).get();
        // A later event on the same key proves that the duplicate has been consumed.
        ok(login("mei.tan"), "POST", url + "/pick-up", "{\"version\":0}");
        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> assertThat(notifications(id)).isEqualTo(2));
    }

    @Test
    void onlyOneOfTwoOfficersCanPickUpAClaim() throws Exception {
        String url = submit(login("daniel.wong"));
        var barrier = new CyclicBarrier(2);
        List<Integer> statuses = Stream.of(login("mei.tan"), login("arjun.nair"))
                .map(token -> CompletableFuture.supplyAsync(() -> {
                    try {
                        barrier.await();
                        return call(token, "POST", url + "/pick-up", "{\"version\":0}").status();
                    } catch (Exception e) {
                        throw new IllegalStateException(e);
                    }
                })).toList().stream().map(CompletableFuture::join).toList();
        assertThat(statuses).containsExactlyInAnyOrder(200, 409);
    }

    @Test
    void decisionOnAnOutdatedVersionIsRefused() throws Exception {
        String officer = login("mei.tan");
        String url = submit(login("daniel.wong"));
        ok(officer, "POST", url + "/pick-up", "{\"version\":0}");
        assertThat(call(officer, "POST", url + "/approve", "{\"version\":0,\"amount\":1}").status()).isEqualTo(409);
    }

    @Test
    void accessIsLimitedByOwnerMarketRoleAndAssignment() throws Exception {
        String claimant = login("daniel.wong");
        String url = submit(claimant);
        assertThat(call(null, "GET", url, null).status()).isEqualTo(401);
        assertThat(call(login("priya.menon"), "GET", url, null).status()).isEqualTo(404);
        assertThat(call(login("dewi.lestari"), "GET", url, null).status()).isEqualTo(404);
        assertThat(call(claimant, "POST", url + "/pick-up", "{\"version\":0}").status()).isEqualTo(403);
        assertThat(call(claimant, "GET", "/api/claims", null).status()).isEqualTo(403);
        assertThat(call(claimant, "GET", "/api/reports/exposure", null).status()).isEqualTo(403);
        ok(login("mei.tan"), "POST", url + "/pick-up", "{\"version\":0}");
        assertThat(call(login("arjun.nair"), "POST", url + "/reject", "{\"version\":1,\"reason\":\"x\"}").status())
                .isEqualTo(409);
        // An officer asking for another market still gets their own.
        JsonNode page = ok(login("dewi.lestari"), "GET", "/api/claims?market=SG", null);
        assertThat(page.at("/items").valueStream().map(item -> item.get("market").asString())).containsOnly("ID");
    }

    @Test
    void exposureFollowsTheReserveThenTheApprovedAmount() throws Exception {
        String officer = login("ploy.s");
        JsonNode before = exposure(officer);
        String url = submit(login("somchai.p"));
        JsonNode submitted = exposure(officer);
        assertThat(change(before, submitted, "total")).isEqualByComparingTo("0");
        assertThat(change(before, submitted, "claimsWithoutReserve")).isEqualByComparingTo("1");

        ok(officer, "POST", url + "/pick-up", "{\"version\":0}");
        ok(officer, "PUT", url + "/reserve", "{\"version\":1,\"amount\":800}");
        assertThat(change(before, exposure(officer), "total")).isEqualByComparingTo("800");
        ok(officer, "POST", url + "/approve", "{\"version\":2,\"amount\":600}");
        assertThat(change(before, exposure(officer), "total")).isEqualByComparingTo("600");
        ok(officer, "POST", url + "/settle", "{\"version\":3,\"paymentReference\":\"PAY-2\"}");
        assertThat(change(before, exposure(officer), "total")).isEqualByComparingTo("0");
    }

    @Test
    void managerSeesEveryMarketInItsOwnCurrency() throws Exception {
        String manager = login("grace.lim");
        JsonNode exposure = ok(manager, "GET", "/api/reports/exposure", null);
        assertThat(exposure.valueStream().map(row -> row.get("currency").asString()))
                .containsExactlyInAnyOrder("SGD", "HKD", "AUD", "IDR", "THB", "MYR");
        assertThat(ok(manager, "GET", "/api/reports/workload", null)).hasSize(8);
        assertThat(ok(manager, "GET", "/api/reports/status?market=SG", null)).isNotEmpty();
    }

    @Test
    void invalidInputIsExplainedPerField() throws Exception {
        Response response = call(login("daniel.wong"), "POST", "/api/claims",
                CLAIM.replace("1000.00", "-5").replace("MTR-1", ""));
        assertThat(response.status()).isEqualTo(400);
        assertThat(response.body().get("errors").propertyNames()).containsExactlyInAnyOrder("claimedAmount", "policyNumber");
    }

    @Test
    void wrongPasswordIsRefused() throws Exception {
        assertThat(call(null, "POST", "/api/auth/login",
                "{\"email\":\"mei.tan@demo.claims.test\",\"password\":\"wrong\"}").status()).isEqualTo(401);
    }

    private long notifications(UUID claimId) {
        return jdbc.sql("SELECT count(*) FROM notification WHERE claim_id = ?").param(claimId)
                .query(Long.class).single();
    }

    private JsonNode exposure(String token) throws Exception {
        return ok(token, "GET", "/api/reports/exposure", null).get(0);
    }

    private static BigDecimal change(JsonNode before, JsonNode after, String field) {
        return after.get(field).decimalValue().subtract(before.get(field).decimalValue());
    }

    private String submit(String token) throws Exception {
        Response response = call(token, "POST", "/api/claims", CLAIM);
        assertThat(response.status()).isEqualTo(201);
        return "/api/claims/" + response.body().at("/summary/id").asString();
    }

    private String login(String name) throws Exception {
        return ok(null, "POST", "/api/auth/login",
                "{\"email\":\"" + name + "@demo.claims.test\",\"password\":\"demo1234\"}").get("token").asString();
    }

    private JsonNode ok(String token, String method, String url, String body) throws Exception {
        Response response = call(token, method, url, body);
        assertThat(response.status()).as("%s %s: %s", method, url, response.body()).isEqualTo(200);
        return response.body();
    }

    private Response call(String token, String method, String url, String body) throws Exception {
        var request = request(HttpMethod.valueOf(method), url);
        if (token != null) {
            request.header("Authorization", "Bearer " + token);
        }
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        var response = mvc.perform(request).andReturn().getResponse();
        return new Response(response.getStatus(), json.readTree(response.getContentAsString()));
    }
}
