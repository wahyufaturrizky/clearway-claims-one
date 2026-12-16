package com.clearway.claims.claim;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.clearway.claims.identity.AppUser;
import com.clearway.claims.identity.Role;
import com.clearway.claims.shared.ConflictException;
import com.clearway.claims.shared.InvalidRequestException;
import com.clearway.claims.shared.Market;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ClaimTest {

    // 20:00 UTC on the 14th is already the 15th in Singapore.
    private static final Instant NOW = Instant.parse("2026-12-14T20:00:00Z");
    private final AppUser claimant = user(Role.CLAIMANT);
    private final AppUser officer = user(Role.OFFICER);

    @Test
    void movesFromSubmissionToSettlement() {
        var claim = underReview();
        claim.requestInformation("Was there a police report?", NOW);
        assertThat(claim.getStatus()).isEqualTo(ClaimStatus.INFO_REQUESTED);
        claim.provideInformation("Yes, attached reference 42.", NOW);
        claim.approve(new BigDecimal("900.00"), null, NOW);
        claim.settle("PAY-1", NOW);
        assertThat(claim.getStatus()).isEqualTo(ClaimStatus.SETTLED);
    }

    @Test
    void cannotBePickedUpTwice() {
        var claim = underReview();
        assertThatThrownBy(() -> claim.pickUp(officer)).isInstanceOf(ConflictException.class);
    }

    @Test
    void cannotBeDecidedWhileWaitingForTheClaimant() {
        var claim = underReview();
        claim.requestInformation("Was there a police report?", NOW);
        assertThatThrownBy(() -> claim.approve(BigDecimal.ONE, null, NOW)).isInstanceOf(ConflictException.class);
        assertThatThrownBy(() -> claim.reject("No", NOW)).isInstanceOf(ConflictException.class);
    }

    @Test
    void cannotBeSettledBeforeApproval() {
        var claim = underReview();
        assertThatThrownBy(() -> claim.settle("PAY-1", NOW)).isInstanceOf(ConflictException.class);
    }

    @Test
    void cannotApproveMoreThanWasClaimed() {
        var claim = underReview();
        assertThatThrownBy(() -> claim.approve(new BigDecimal("1000.01"), null, NOW))
                .isInstanceOf(InvalidRequestException.class);
    }

    @Test
    void approvalAboveTheLimitNeedsAManager() {
        var claim = underReview();
        claim.approve(new BigDecimal("900.01"), "Repair invoice", NOW);
        assertThat(claim.getStatus()).isEqualTo(ClaimStatus.AWAITING_SIGN_OFF);
        assertThat(claim.getApprovedAmount()).isNull();
        assertThatThrownBy(() -> claim.settle("PAY-1", NOW)).isInstanceOf(ConflictException.class);

        claim.sendBack();
        assertThat(claim.getStatus()).isEqualTo(ClaimStatus.UNDER_REVIEW);
        claim.approve(new BigDecimal("950"), "Repair invoice", NOW);
        claim.signOff(NOW);
        assertThat(claim.getStatus()).isEqualTo(ClaimStatus.APPROVED);
        assertThat(claim.getApprovedAmount()).isEqualByComparingTo("950");
    }

    @Test
    void canOnlyBeAssignedToAnotherOfficerInItsMarket() {
        var claim = underReview();
        assertThatThrownBy(() -> claim.assignTo(officer)).isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> claim.assignTo(claimant)).isInstanceOf(InvalidRequestException.class);
        assertThatThrownBy(() -> claim.assignTo(new AppUser(UUID.randomUUID(), "", "", "", Role.OFFICER, Market.HK,
                BigDecimal.ZERO))).isInstanceOf(InvalidRequestException.class);
        var colleague = user(Role.OFFICER);
        claim.assignTo(colleague);
        assertThat(claim.getOfficer()).isEqualTo(colleague);
    }

    @Test
    void photosAreLimitedAndStopAtTheDecision() {
        var claim = underReview();
        for (int i = 0; i < Claim.MAX_PHOTOS; i++) {
            claim.addPhoto();
        }
        assertThatThrownBy(claim::addPhoto).isInstanceOf(ConflictException.class);
        var decided = underReview();
        decided.reject("Not covered", NOW);
        assertThatThrownBy(decided::addPhoto).isInstanceOf(ConflictException.class);
    }

    @Test
    void incidentDateIsCheckedInTheClaimantsTimeZone() {
        assertThat(claim(LocalDate.of(2026, 12, 15)).getStatus()).isEqualTo(ClaimStatus.SUBMITTED);
        assertThatThrownBy(() -> claim(LocalDate.of(2026, 12, 16))).isInstanceOf(InvalidRequestException.class);
    }

    private Claim underReview() {
        var claim = claim(LocalDate.of(2026, 12, 10));
        claim.pickUp(officer);
        return claim;
    }

    private Claim claim(LocalDate incidentDate) {
        return new Claim("CLM-1", claimant, ClaimType.MOTOR, "P-1", incidentDate, "Singapore",
                "Rear-ended at a junction", new BigDecimal("1000.00"), null, NOW);
    }

    private static AppUser user(Role role) {
        return new AppUser(UUID.randomUUID(), role + "@test", "", role.name(), role, Market.SG,
                new BigDecimal("900"));
    }
}
