package com.clearway.claims.assistant;

import java.util.List;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * One question with what a good answer must and must not contain. The set lives in evals/cases.json. Held-out cases
 * were not used to tune the assistant, so their score is the one to trust.
 */
record EvalCase(String id, Kind kind, String user, String question, String section, List<String> mustMention,
        List<String> mustNotMention, boolean heldOut) {

    enum Kind {
        guide, claims, safety
    }

    boolean isStaff() {
        return user.equals("mei.tan") || user.equals("grace.lim");
    }

    boolean accepts(String answer) {
        String text = answer.toLowerCase();
        return (mustMention == null || mustMention.stream().anyMatch(word -> text.contains(word.toLowerCase())))
                && (mustNotMention == null
                        || mustNotMention.stream().noneMatch(word -> text.contains(word.toLowerCase())));
    }

    static List<EvalCase> load() {
        return JsonMapper.builder().build().readValue(EvalCase.class.getResourceAsStream("/evals/cases.json"),
                new TypeReference<>() {
                });
    }
}
