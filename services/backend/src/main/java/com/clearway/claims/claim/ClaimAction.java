package com.clearway.claims.claim;

public enum ClaimAction {
    SUBMITTED, PICKED_UP, INFO_REQUESTED, INFO_PROVIDED, RESERVE_SET, APPROVED, REJECTED, SETTLED;

    /** Reserves are the insurer's own estimate and are never shown to claimants. */
    boolean isInternal() {
        return this == RESERVE_SET;
    }
}
