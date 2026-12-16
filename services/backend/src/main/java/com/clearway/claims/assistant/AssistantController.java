package com.clearway.claims.assistant;

import com.clearway.claims.assistant.Assistant.Answer;
import com.clearway.claims.assistant.Assistant.Turn;
import com.clearway.claims.identity.CurrentUser;
import com.clearway.claims.shared.RateLimiter;
import com.clearway.claims.shared.TooManyRequestsException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/assistant")
class AssistantController {

    private static final int MAX_QUESTIONS = 30;
    private static final Duration WINDOW = Duration.ofMinutes(10);

    /** `model` is null when answers come from lookups only. */
    record Status(String model, List<String> suggestions) {
    }

    record EarlierTurn(@NotBlank @Size(max = 500) String question, @NotBlank @Size(max = 4000) String answer) {
    }

    record Question(@NotBlank @Size(max = 500) String question,
            @NotNull @Size(max = 3) List<@Valid EarlierTurn> earlier) {
    }

    private final Assistant assistant;
    private final AssistantTools tools;
    private final ModelGateway gateway;
    private final RateLimiter limiter;

    AssistantController(Assistant assistant, AssistantTools tools, ModelGateway gateway, RateLimiter limiter) {
        this.assistant = assistant;
        this.tools = tools;
        this.gateway = gateway;
        this.limiter = limiter;
    }

    @GetMapping
    Status status(@AuthenticationPrincipal Jwt jwt) {
        return new Status(gateway.current().map(AssistantSettings.Endpoint::model).orElse(null),
                tools.suggestions(CurrentUser.from(jwt)).keySet().stream().sorted().toList());
    }

    @PostMapping
    Answer ask(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Question request) {
        var user = CurrentUser.from(jwt);
        String bucket = "assistant:" + user.id();
        if (limiter.count(bucket, WINDOW) >= MAX_QUESTIONS) {
            throw new TooManyRequestsException("That is a lot of questions. Try again in a few minutes.");
        }
        limiter.record(bucket);
        return assistant.ask(user, request.question().strip(), request.earlier().stream()
                .map(turn -> new Turn(turn.question(), turn.answer())).toList());
    }
}
