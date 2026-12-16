package com.clearway.claims.assistant;

import com.clearway.claims.claim.ClaimFacts;
import com.clearway.claims.identity.CurrentUser;
import com.clearway.claims.identity.Role;
import com.clearway.claims.reporting.ReportQueries;
import com.clearway.claims.reporting.ReportQueries.OfficerWorkload;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.BiFunction;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * What the assistant may look up. Every tool reads and none changes anything. Each one runs as the signed-in person,
 * so a model that is tricked into asking for too much still gets only what that person could open themselves.
 */
@Component
class AssistantTools {

    /** `label` is what the person sees. `description` is what the model sees. */
    record Tool(String name, String label, String description, boolean needsReference,
            BiFunction<CurrentUser, String, String> run) {

        Object definition() {
            Map<String, Object> parameters = needsReference
                    ? Map.of("type", "object", "required", List.of("reference"), "properties",
                            Map.of("reference", Map.of("type", "string", "description", "For example CLM-2026-000123")))
                    : Map.of("type", "object", "properties", Map.of());
            return Map.of("type", "function", "function",
                    Map.of("name", name, "description", description, "parameters", parameters));
        }

        String run(CurrentUser user, JsonNode arguments) {
            String reference = arguments.path("reference").asString("");
            if (needsReference && reference.isBlank()) {
                return "A claim reference is required.";
            }
            return run.apply(user, reference);
        }
    }

    private final Tool claim;
    private final Tool myClaims;
    private final Tool unassigned;
    private final Tool liability;
    private final Tool workload;

    AssistantTools(ClaimFacts claims, ReportQueries reports) {
        claim = new Tool("get_claim", "One claim", "Everything about one claim, by its reference.", true,
                claims::claim);
        myClaims = new Tool("list_my_claims", "Your claims",
                "The claims of the person asking, with status, amount and age.", false,
                (user, none) -> claims.mine(user));
        unassigned = new Tool("list_unassigned_claims", "Unassigned claims",
                "Claims nobody has picked up yet, oldest first.", false, (user, none) -> claims.unassigned(user));
        liability = new Tool("get_liability", "Outstanding liability",
                "Outstanding liability (exposure) per market and currency.", false,
                (user, none) -> reports.exposure(user, null).stream()
                        .map(row -> String.format(Locale.ENGLISH,
                                "%s: %s %,.2f in total (%,.2f reserved, %,.2f approved but unpaid), %d open claims, ",
                                row.market(), row.currency(), row.total(), row.reserved(), row.approvedUnpaid(),
                                row.openClaims())
                                + row.claimsWithoutReserve() + " without a reserve")
                        .collect(Collectors.joining("\n")));
        workload = new Tool("get_workload", "Officer workload", "Open claims per claims officer, most first.", false,
                (user, none) -> describe(reports.workload(user, null)));
    }

    /** Sorted and added up here, because language models are unreliable at both. */
    private static String describe(List<OfficerWorkload> team) {
        long most = team.stream().mapToLong(AssistantTools::open).max().orElse(0);
        String busiest = team.stream().filter(row -> open(row) == most).map(OfficerWorkload::officerName)
                .collect(Collectors.joining(" and "));
        return "Most open claims: " + busiest + " (" + most + ")\n" + team.stream()
                .sorted(Comparator.comparingLong(AssistantTools::open).reversed())
                .map(row -> "%s (%s): %d open, of which %d in review, %d waiting for the claimant, %d with a manager"
                        .formatted(row.officerName(), row.market(), open(row), row.underReview(),
                                row.waitingForClaimant(), row.awaitingSignOff()))
                .collect(Collectors.joining("\n"));
    }

    private static long open(OfficerWorkload row) {
        return row.underReview() + row.waitingForClaimant() + row.awaitingSignOff();
    }

    List<Tool> availableTo(CurrentUser user) {
        return switch (user.role()) {
            case CLAIMANT -> List.of(myClaims, claim);
            case OFFICER -> List.of(myClaims, claim, unassigned, liability, workload);
            case MANAGER -> List.of(claim, unassigned, liability, workload);
        };
    }

    /** Questions offered as buttons. Those with a tool can be answered without any model. */
    Map<String, List<Tool>> suggestions(CurrentUser user) {
        if (user.role() == Role.CLAIMANT) {
            return Map.of("What is happening with my claims?", List.of(myClaims),
                    "What photos should I take?", List.of());
        }
        if (user.role() == Role.OFFICER) {
            return Map.of("What should I pick up next?", List.of(unassigned),
                    "When does a manager have to sign off?", List.of());
        }
        return Map.of("What is our outstanding liability?", List.of(liability),
                "Who has the most open claims?", List.of(workload));
    }

    static String normalise(String question) {
        return question.strip().toLowerCase(Locale.ROOT);
    }
}
