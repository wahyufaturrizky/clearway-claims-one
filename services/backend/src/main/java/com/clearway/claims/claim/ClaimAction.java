package com.clearway.claims.claim;

public enum ClaimAction {
    SUBMITTED, PHOTO_ADDED, PICKED_UP, ASSIGNED, INFO_REQUESTED, INFO_PROVIDED, RESERVE_SET, SIGN_OFF_REQUESTED,
    SENT_BACK, APPROVED, REJECTED, SETTLED;

    /** Steps inside the insurer. Claimants never see them. */
    boolean isInternal() {
        return switch (this) {
            case ASSIGNED, RESERVE_SET, SIGN_OFF_REQUESTED, SENT_BACK -> true;
            default -> false;
        };
    }

    /** Events exist to tell somebody something. These two only change the claim itself. */
    boolean isPublished() {
        return this != RESERVE_SET && this != SIGN_OFF_REQUESTED;
    }
}
