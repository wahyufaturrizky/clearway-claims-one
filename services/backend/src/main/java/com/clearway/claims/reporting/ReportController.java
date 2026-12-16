package com.clearway.claims.reporting;

import com.clearway.claims.identity.CurrentUser;
import com.clearway.claims.reporting.ReportQueries.Exposure;
import com.clearway.claims.reporting.ReportQueries.OfficerWorkload;
import com.clearway.claims.reporting.ReportQueries.StatusCount;
import com.clearway.claims.shared.Market;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/reports")
@PreAuthorize("hasAnyRole('OFFICER', 'MANAGER')")
class ReportController {

    private final ReportQueries reports;

    ReportController(ReportQueries reports) {
        this.reports = reports;
    }

    @GetMapping("/status")
    List<StatusCount> statusCounts(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) Market market) {
        return reports.status(CurrentUser.from(jwt), market);
    }

    @GetMapping("/workload")
    List<OfficerWorkload> workload(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) Market market) {
        return reports.workload(CurrentUser.from(jwt), market);
    }

    @GetMapping("/exposure")
    List<Exposure> exposure(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) Market market) {
        return reports.exposure(CurrentUser.from(jwt), market);
    }
}
