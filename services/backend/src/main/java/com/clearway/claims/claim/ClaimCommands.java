package com.clearway.claims.claim;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Request bodies. Staff commands carry the version the person was looking at, so a decision made on
 * outdated information is refused.
 */
final class ClaimCommands {

    private ClaimCommands() {
    }

    record SubmitClaim(@NotNull ClaimType type, @NotBlank @Size(max = 40) String policyNumber,
            @NotNull LocalDate incidentDate, @NotBlank @Size(max = 200) String incidentLocation,
            @NotBlank @Size(min = 20, max = 4000) String description,
            @NotNull @Positive @Digits(integer = 15, fraction = 2) BigDecimal claimedAmount) {
    }

    record ProvideInformation(@NotBlank @Size(max = 4000) String answer) {
    }

    record PickUp(@NotNull Long version) {
    }

    record RequestInformation(@NotNull Long version, @NotBlank @Size(max = 2000) String question) {
    }

    record SetReserve(@NotNull Long version,
            @NotNull @DecimalMin("0") @Digits(integer = 15, fraction = 2) BigDecimal amount) {
    }

    record Approve(@NotNull Long version,
            @NotNull @Positive @Digits(integer = 15, fraction = 2) BigDecimal amount,
            @Size(max = 2000) String note) {
    }

    record Reject(@NotNull Long version, @NotBlank @Size(max = 2000) String reason) {
    }

    record Assign(@NotNull Long version, @NotNull UUID officerId, @NotBlank @Size(max = 500) String reason) {
    }

    record SignOff(@NotNull Long version) {
    }

    record SendBack(@NotNull Long version, @NotBlank @Size(max = 2000) String reason) {
    }

    record Settle(@NotNull Long version, @NotBlank @Size(max = 80) String paymentReference) {
    }
}
