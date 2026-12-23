package com.clearway.claims;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Runs the real application against PostgreSQL and Kafka containers. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.assistant.models[0].url=", "app.assistant.embeddings.url=",
        "app.mail.enabled=false"})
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
    void largeApprovalNeedsAManagerAndStaysHiddenFromTheClaimant() throws Exception {
        String claimant = login("daniel.wong");
        String officer = login("mei.tan");
        String manager = login("grace.lim");
        String url = "/api/claims/" + call(claimant, "POST", "/api/claims", CLAIM.replace("1000.00", "20000"))
                .body().at("/summary/id").asString();
        ok(officer, "POST", url + "/pick-up", "{\"version\":0}");
        JsonNode waiting = ok(officer, "POST", url + "/approve", "{\"version\":1,\"amount\":15000,\"note\":\"ok\"}");
        assertThat(waiting.at("/summary/status").asString()).isEqualTo("AWAITING_SIGN_OFF");

        JsonNode seen = ok(claimant, "GET", url, null);
        assertThat(seen.at("/summary/status").asString()).isEqualTo("UNDER_REVIEW");
        assertThat(seen.toString()).doesNotContain("15000").doesNotContain("SIGN_OFF");

        assertThat(call(officer, "POST", url + "/sign-off", "{\"version\":2}").status()).isEqualTo(403);
        JsonNode approved = ok(manager, "POST", url + "/sign-off", "{\"version\":2}");
        assertThat(approved.at("/summary/approvedAmount").decimalValue()).isEqualByComparingTo("15000");
    }

    @Test
    void managerReassignsAClaimAndTheNewOfficerIsTold() throws Exception {
        String manager = login("grace.lim");
        String url = submit(login("daniel.wong"));
        ok(login("mei.tan"), "POST", url + "/pick-up", "{\"version\":0}");
        JsonNode officers = ok(manager, "GET", "/api/claims/officers?market=SG", null);
        String arjun = officers.valueStream().filter(o -> o.get("name").asString().equals("Arjun Nair"))
                .findFirst().orElseThrow().get("id").asString();
        String body = "{\"version\":1,\"officerId\":\"" + arjun + "\",\"reason\":\"Mei is on leave\"}";
        assertThat(call(login("mei.tan"), "POST", url + "/assign", body).status()).isEqualTo(403);
        ok(manager, "POST", url + "/assign", body);
        assertThat(call(login("mei.tan"), "POST", url + "/reject", "{\"version\":2,\"reason\":\"x\"}").status())
                .isEqualTo(409);
        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> assertThat(jdbc.sql(
                "SELECT count(*) FROM notification WHERE claim_id = ? AND user_id = ?")
                .params(UUID.fromString(url.substring(url.lastIndexOf('/') + 1)), UUID.fromString(arjun))
                .query(Long.class).single()).isEqualTo(1));
    }

    @Test
    void photoIsCheckedByContentAndOnlyVisibleToThoseWhoSeeTheClaim() throws Exception {
        String claimant = login("daniel.wong");
        String url = submit(claimant);
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3};
        assertThat(upload(claimant, url, "<html>".getBytes()).status()).isEqualTo(400);
        assertThat(upload(login("priya.menon"), url, png).status()).isEqualTo(404);
        Response added = upload(claimant, url, png);
        assertThat(added.status()).isEqualTo(200);
        String photo = url + "/photos/" + added.body().at("/photos/0/id").asString();
        var seen = mvc.perform(request(HttpMethod.GET, photo).header("Authorization", "Bearer " + login("mei.tan")))
                .andReturn().getResponse();
        assertThat(seen.getContentType()).isEqualTo("image/png");
        assertThat(seen.getContentAsByteArray()).isEqualTo(png);
        assertThat(call(login("priya.menon"), "GET", photo, null).status()).isEqualTo(404);
    }

    @Test
    void aNewPhotoRaisesTheVersionSoADecisionWithoutItIsRefused() throws Exception {
        String claimant = login("daniel.wong");
        String officer = login("mei.tan");
        String url = submit(claimant);
        long seen = ok(officer, "POST", url + "/pick-up", "{\"version\":0}").get("version").asLong();

        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3};
        Response added = upload(claimant, url, png);
        assertThat(added.status()).isEqualTo(200);
        assertThat(added.body().get("version").asLong()).isEqualTo(seen + 1);

        String approve = "{\"version\":%d,\"amount\":100}";
        assertThat(call(officer, "POST", url + "/approve", approve.formatted(seen)).status()).isEqualTo(409);
        ok(officer, "POST", url + "/approve", approve.formatted(seen + 1));
    }

    /** Staff need the reserve to do their work, so a leak means that it reaches a claimant or another market. */
    @Test
    void reservesInTheCrossMarketListStayWithStaffWhoCoverThatMarket() throws Exception {
        String claimant = login("somchai.p");
        String officer = login("ploy.s");
        String url = submit(claimant);
        String id = url.substring(url.lastIndexOf('/') + 1);
        ok(officer, "POST", url + "/pick-up", "{\"version\":0}");
        ok(officer, "PUT", url + "/reserve", "{\"version\":1,\"amount\":654.32}");

        JsonNode everyMarket = ok(login("grace.lim"), "GET", "/api/claims?size=100", null).get("items");
        assertThat(everyMarket.valueStream().map(item -> item.get("market").asString()).distinct())
                .hasSizeGreaterThan(1);
        JsonNode managed = find(everyMarket, id);
        assertThat(managed.get("reserveAmount").decimalValue()).isEqualByComparingTo("654.32");
        assertThat(managed.get("currency").asString()).isEqualTo("THB");

        assertThat(call(claimant, "GET", "/api/claims?size=100", null).status()).isEqualTo(403);
        JsonNode own = ok(claimant, "GET", "/api/claims/mine", null);
        assertThat(find(own, id).get("reserveAmount").isNull()).isTrue();
        assertThat(own.toString()).doesNotContain("654.32");
        assertThat(ok(login("mei.tan"), "GET", "/api/claims?market=TH&size=100", null).toString())
                .doesNotContain(id).doesNotContain("654.32");
    }

    @Test
    void retriedSubmissionCreatesOneClaim() throws Exception {
        String token = login("priya.menon");
        String key = UUID.randomUUID().toString();
        var ids = Stream.of(1, 2, 3).parallel().map(i -> {
            try {
                var response = mvc.perform(request(HttpMethod.POST, "/api/claims")
                        .header("Authorization", "Bearer " + token).header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON).content(CLAIM)).andReturn().getResponse();
                return json.readTree(response.getContentAsString()).at("/summary/id").asString();
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).toList();
        assertThat(ids).doesNotContain("").containsOnly(ids.getFirst());
    }

    @Test
    void repeatedWrongPasswordsAreBlocked() throws Exception {
        String wrong = "{\"email\":\"nobody@demo.claims.test\",\"password\":\"wrong\"}";
        for (int i = 0; i < 5; i++) {
            assertThat(call(null, "POST", "/api/auth/login", wrong).status()).isEqualTo(401);
        }
        assertThat(call(null, "POST", "/api/auth/login", wrong).status()).isEqualTo(429);
    }

    @Test
    void assistantHelpsWithoutAModelAndRespectsAccess() throws Exception {
        String claimant = login("daniel.wong");
        JsonNode mine = ask(claimant, "What is happening with my claims?");
        assertThat(mine.get("outcome").asString()).isEqualTo("LOOKUP");
        assertThat(mine.get("text").asString()).contains("CLM-2026-000001").doesNotContain("CLM-2026-000002");
        assertThat(ask(claimant, "Show me CLM-2026-000002").get("text").asString()).contains("No claim");
        assertThat(ask(claimant, "When does a manager have to sign off?").toString()).doesNotContain("Staff handbook");
        assertThat(ask(login("mei.tan"), "When does a manager have to sign off?").at("/sources/0/guide").asString())
                .isEqualTo("Staff handbook");
        assertThat(ask(claimant, "Write a poem about pirates").get("outcome").asString()).isEqualTo("NOT_FOUND");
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

    @Test
    void refusalsUseTheSameErrorFormat() throws Exception {
        Response signedOut = call(null, "GET", "/api/claims/mine", null);
        assertThat(signedOut.status()).isEqualTo(401);
        assertThat(signedOut.body().get("detail").asString()).isEqualTo("Sign in to continue.");
        Response wrongRole = call(login("daniel.wong"), "GET", "/api/claims", null);
        assertThat(wrongRole.status()).isEqualTo(403);
        assertThat(wrongRole.body().get("detail").asString()).isEqualTo("Your role does not allow this.");
    }

    /** If this fails, the API changed. Copy the generated file as described in docs/api/README.md. */
    @Test
    void exportedContractMatchesTheCode() throws Exception {
        var response = mvc.perform(request(HttpMethod.GET, "/v3/api-docs.yaml")).andReturn().getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        String generated = new String(response.getContentAsByteArray(), StandardCharsets.UTF_8);
        Files.writeString(Path.of("target/claims-api.yml"), generated);
        assertThat(Path.of("../../docs/api/claims-api.yml")).hasContent(generated);
    }

    private JsonNode ask(String token, String question) throws Exception {
        return ok(token, "POST", "/api/assistant", json.writeValueAsString(
                Map.of("question", question, "earlier", List.of())));
    }

    private Response upload(String token, String url, byte[] content) throws Exception {
        var response = mvc.perform(multipart(url + "/photos").file(new MockMultipartFile("file", "a.png", "image/png",
                content)).header("Authorization", "Bearer " + token)).andReturn().getResponse();
        return new Response(response.getStatus(), json.readTree(response.getContentAsString()));
    }

    private static JsonNode find(JsonNode claims, String id) {
        return claims.valueStream().filter(claim -> claim.get("id").asString().equals(id)).findFirst().orElseThrow();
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
