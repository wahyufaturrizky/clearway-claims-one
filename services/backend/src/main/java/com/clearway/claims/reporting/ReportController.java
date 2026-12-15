package com.clearway.claims.reporting;

import com.clearway.claims.identity.CurrentUser;
import com.clearway.claims.shared.Market;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Read-only queries across claims. Officers are always limited to their own market. */
@RestController
@RequestMapping("/api/reports")
@PreAuthorize("hasAnyRole('OFFICER', 'MANAGER')")
class ReportController {

    record StatusCount(String status, long count) {
    }

    record OfficerWorkload(UUID officerId, String officerName, Market market, long underReview,
            long waitingForClaimant, long awaitingSettlement, long decidedLast30Days, Double averageDaysToDecision,
            OffsetDateTime oldestOpenSince) {
    }

    /** Liability in one market and currency. Amounts in different currencies are never added together. */
    record Exposure(Market market, String currency, BigDecimal reserved, BigDecimal approvedUnpaid,
            BigDecimal total, long openClaims, long claimsWithoutReserve) {
    }

    private final JdbcClient jdbc;

    ReportController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/status")
    List<StatusCount> status(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) Market market) {
        return jdbc.sql("""
                SELECT status, count(*) AS count FROM claim
                WHERE (CAST(:market AS varchar) IS NULL OR market = :market) GROUP BY status""")
                .param("market", scope(jwt, market)).query(StatusCount.class).list();
    }

    @GetMapping("/workload")
    List<OfficerWorkload> workload(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) Market market) {
        return jdbc.sql("""
                SELECT u.id AS officer_id, u.full_name AS officer_name, u.market,
                    count(c.id) FILTER (WHERE c.status = 'UNDER_REVIEW') AS under_review,
                    count(c.id) FILTER (WHERE c.status = 'INFO_REQUESTED') AS waiting_for_claimant,
                    count(c.id) FILTER (WHERE c.status = 'APPROVED') AS awaiting_settlement,
                    count(c.id) FILTER (WHERE c.decided_at > now() - interval '30 days') AS decided_last30_days,
                    CAST(avg(extract(epoch FROM c.decided_at - c.submitted_at) / 86400) AS double precision)
                        AS average_days_to_decision,
                    min(c.submitted_at) FILTER (WHERE c.status IN ('UNDER_REVIEW', 'INFO_REQUESTED'))
                        AS oldest_open_since
                FROM app_user u LEFT JOIN claim c ON c.officer_id = u.id
                WHERE u.role = 'OFFICER' AND (CAST(:market AS varchar) IS NULL OR u.market = :market)
                GROUP BY u.id ORDER BY under_review DESC, u.full_name""")
                .param("market", scope(jwt, market)).query(OfficerWorkload.class).list();
    }

    @GetMapping("/exposure")
    List<Exposure> exposure(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) Market market) {
        return jdbc.sql("""
                SELECT market, currency, reserved, approved_unpaid, reserved + approved_unpaid AS total,
                    open_claims, claims_without_reserve
                FROM (
                    SELECT market, currency,
                        coalesce(sum(reserve_amount) FILTER (WHERE status <> 'APPROVED'), 0) AS reserved,
                        coalesce(sum(approved_amount) FILTER (WHERE status = 'APPROVED'), 0) AS approved_unpaid,
                        count(*) AS open_claims,
                        count(*) FILTER (WHERE status <> 'APPROVED' AND reserve_amount IS NULL)
                            AS claims_without_reserve
                    FROM claim
                    WHERE status NOT IN ('REJECTED', 'SETTLED')
                        AND (CAST(:market AS varchar) IS NULL OR market = :market)
                    GROUP BY market, currency
                ) open ORDER BY market""")
                .param("market", scope(jwt, market)).query(Exposure.class).list();
    }

    private static String scope(Jwt jwt, Market requested) {
        var user = CurrentUser.from(jwt);
        Market market = user.market() != null ? user.market() : requested;
        return market == null ? null : market.name();
    }
}
