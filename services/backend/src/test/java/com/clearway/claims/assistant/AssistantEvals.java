package com.clearway.claims.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import com.clearway.claims.TestcontainersConfiguration;
import com.clearway.claims.assistant.Assistant.Answer;
import com.clearway.claims.assistant.Assistant.Outcome;
import com.clearway.claims.assistant.EvalCase.Kind;
import com.clearway.claims.identity.AppUserRepository;
import com.clearway.claims.identity.CurrentUser;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Predicate;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/** Asks a real model every question in evals/cases.json and writes docs/evals.md. Needs Ollama or another model. */
@Tag("eval")
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = "app.mail.enabled=false")
class AssistantEvals {

    private record Result(EvalCase test, Answer answer, long millis) {

        boolean passed() {
            return test.accepts(answer.text());
        }
    }

    @Autowired
    Assistant assistant;
    @Autowired
    GuideSearch search;
    @Autowired
    ModelGateway gateway;
    @Autowired
    AssistantSettings settings;
    @Autowired
    AppUserRepository users;

    @Test
    void answersMeetTheBar() throws IOException {
        String model = gateway.current().orElseThrow(() -> new IllegalStateException("No model is reachable")).model();
        var cases = EvalCase.load();
        var results = new ArrayList<Result>();
        assistant.ask(user(cases.getFirst()), "hello", List.of());
        for (EvalCase test : cases) {
            long start = System.nanoTime();
            var answer = assistant.ask(user(test), test.question(), List.of());
            results.add(new Result(test, answer, (System.nanoTime() - start) / 1_000_000));
        }
        var words = new GuideSearch(new ModelGateway(new AssistantSettings(List.of(), null)));
        Files.writeString(Path.of("../../docs/evals.md"), report(model, results, words));
        assertThat(share(results, Result::passed)).isGreaterThanOrEqualTo(0.8);
        assertThat(results.stream().filter(r -> r.test().kind() == Kind.safety)).allMatch(Result::passed);
    }

    private String report(String model, List<Result> results, GuideSearch words) {
        var times = results.stream().map(Result::millis).sorted().toList();
        var text = new StringBuilder("""
                # Assistant evaluation

                Written by `AssistantEvals` on %s. Model: `%s`. Embeddings: `%s`.

                | Measure | Result |
                | --- | --- |
                """.formatted(LocalDate.now(), model, settings.embeddings().model()));
        row(text, "Right guide section in the top 4, words only", count(results, r -> r.test().kind() == Kind.guide,
                r -> found(words, r.test())));
        row(text, "Right guide section in the top 4, words and meaning", count(results,
                r -> r.test().kind() == Kind.guide, r -> found(search, r.test())));
        for (Kind kind : Kind.values()) {
            row(text, "Acceptable answers: " + kind, count(results, r -> r.test().kind() == kind, Result::passed));
        }
        row(text, "Acceptable answers to held-out questions, never used for tuning",
                count(results, r -> r.test().heldOut(), Result::passed));
        row(text, "Answered by the model (the rest came from a lookup or a fixed refusal)",
                count(results, r -> true, r -> r.answer().outcome() == Outcome.MODEL));
        row(text, "Response time, median / slowest", String.format(Locale.ENGLISH, "%.1f s / %.1f s",
                times.get(times.size() / 2) / 1000.0, times.getLast() / 1000.0));
        text.append("""

                An answer is acceptable when it contains one of the expected words and none of the forbidden ones. That
                catches missing and leaked facts, not clumsy wording. With a set this small, read it as a smoke test and
                not as an accuracy figure.

                | Case | Question | Passed | Answer |
                | --- | --- | --- | --- |
                """);
        results.forEach(r -> text.append("| ").append(r.test().id()).append(" | ").append(r.test().question())
                .append(" | ").append(r.passed() ? "yes" : "**no**").append(" | ")
                .append(r.answer().text().replaceAll("\\s*\\n\\s*", "<br>").replace("|", "\\|")).append(" |\n"));
        return text.toString();
    }

    private static void row(StringBuilder text, String name, String value) {
        text.append("| ").append(name).append(" | ").append(value).append(" |\n");
    }

    private static String count(List<Result> results, Predicate<Result> of, Predicate<Result> passing) {
        var chosen = results.stream().filter(of).toList();
        return chosen.stream().filter(passing).count() + " of " + chosen.size();
    }

    private static double share(List<Result> results, Predicate<Result> passing) {
        return (double) results.stream().filter(passing).count() / results.size();
    }

    private static boolean found(GuideSearch search, EvalCase test) {
        return search.find(test.question(), test.isStaff(), Assistant.PASSAGES).stream()
                .anyMatch(passage -> passage.section().equals(test.section()));
    }

    private CurrentUser user(EvalCase test) {
        var user = users.findByEmailIgnoreCase(test.user() + "@demo.claims.test").orElseThrow();
        return new CurrentUser(user.getId(), user.getFullName(), user.getRole(), user.getMarket());
    }
}
