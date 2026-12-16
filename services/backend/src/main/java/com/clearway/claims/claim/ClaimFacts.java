package com.clearway.claims.claim;

import com.clearway.claims.claim.ClaimViews.ClaimDetail;
import com.clearway.claims.claim.ClaimViews.ClaimPage;
import com.clearway.claims.claim.ClaimViews.ClaimSummary;
import com.clearway.claims.identity.CurrentUser;
import com.clearway.claims.shared.Market;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * Claims as short lines of text, for the assistant. It goes through the same service as the screens, so the same
 * access rules apply and a claimant never gets a reserve.
 */
@Component
public class ClaimFacts {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMMM uuuu", Locale.ENGLISH);
    private static final int MAX_ROWS = 8;

    private final ClaimService claims;

    ClaimFacts(ClaimService claims) {
        this.claims = claims;
    }

    public String claim(CurrentUser user, String reference) {
        return claims.findByReference(user, reference.strip().toUpperCase(Locale.ROOT)).map(ClaimFacts::describe)
                .orElse("No claim with this reference is available to this person.");
    }

    public String mine(CurrentUser user) {
        if (user.isClaimant()) {
            var own = claims.mine(user);
            return list("claim", own, own.size());
        }
        var page = page(user, ClaimService.Assignment.MINE);
        return list("claim assigned to you", page.items(), page.total());
    }

    public String unassigned(CurrentUser user) {
        // The comparison is made here, because language models are unreliable at comparing dates.
        var page = page(user, ClaimService.Assignment.UNASSIGNED);
        String oldest = page.items().isEmpty() ? ""
                : "Pick up next, because it has waited longest: " + page.items().getFirst().reference() + ".\n";
        return oldest + list("unassigned claim", page.items(), page.total());
    }

    private ClaimPage page(CurrentUser user, ClaimService.Assignment assignment) {
        return claims.queue(user, new ClaimService.QueueFilter(null, null, null, assignment, null, 0, MAX_ROWS));
    }

    private static String list(String noun, List<ClaimSummary> items, long total) {
        if (total == 0) {
            return "No " + noun + ".";
        }
        var lines = new ArrayList<String>();
        lines.add(total + " x " + noun + (total > MAX_ROWS ? ", first " + MAX_ROWS : "") + ":");
        items.stream().limit(MAX_ROWS).forEach(claim -> lines.add("- " + headline(claim)));
        return String.join("\n", lines);
    }

    private static String headline(ClaimSummary claim) {
        return claim.reference() + ": " + words(claim.type()) + ", " + words(claim.status()) + ", claimed "
                + money(claim.currency(), claim.claimedAmount()) + ", submitted "
                + day(claim.submittedAt(), claim.market()) + age(claim);
    }

    private static String describe(ClaimDetail detail) {
        var claim = detail.summary();
        var lines = new ArrayList<String>();
        lines.add(headline(claim));
        lines.add("Claims officer: " + (claim.officerName() == null ? "none yet" : claim.officerName()));
        lines.add("Incident: " + DAY.format(claim.incidentDate()) + ", " + claim.incidentLocation());
        lines.add("Claimant's description: " + detail.description());
        lines.add("Photos: " + detail.photos().size());
        if (claim.reserveAmount() != null) {
            lines.add("Reserve: " + money(claim.currency(), claim.reserveAmount()));
        }
        if (claim.proposedAmount() != null) {
            lines.add("Waiting for a manager to sign off: " + money(claim.currency(), claim.proposedAmount()));
        }
        if (claim.approvedAmount() != null) {
            lines.add("Approved: " + money(claim.currency(), claim.approvedAmount()));
        }
        if (detail.decisionNote() != null) {
            lines.add("Officer's note: " + detail.decisionNote());
        }
        detail.informationRequests().forEach(request -> lines.add("Question to the claimant: " + request.question()
                + " Answer: " + (request.answer() == null ? "not answered yet" : request.answer())));
        return String.join("\n", lines);
    }

    private static String age(ClaimSummary claim) {
        return claim.decidedAt() != null ? ""
                : ", open for " + Duration.between(claim.submittedAt(), Instant.now()).toDays() + " days";
    }

    private static String words(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT).replace('_', ' ');
    }

    private static String day(Instant instant, Market market) {
        return DAY.format(instant.atZone(market.zone()));
    }

    private static String money(String currency, BigDecimal amount) {
        return currency + " " + String.format(Locale.ENGLISH, "%,.2f", amount).replaceAll("\\.00$", "");
    }
}
