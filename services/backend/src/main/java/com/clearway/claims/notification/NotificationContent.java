package com.clearway.claims.notification;

import com.clearway.claims.claim.ClaimEvent;
import java.util.UUID;

/** Who hears about an event, and in what words. Every channel uses the same text. */
record NotificationContent(UUID userId, String title, String message) {

    /** Returns null when nobody needs to know. */
    static NotificationContent of(ClaimEvent event) {
        UUID claimant = event.claimantId();
        UUID officer = event.officerId();
        String ref = event.reference();
        return switch (event.action()) {
            case SUBMITTED -> new NotificationContent(claimant, "We received your claim",
                    ref + " is in the queue for a claims officer.");
            case PICKED_UP -> new NotificationContent(claimant, "Your claim is being reviewed",
                    "A claims officer has started reviewing " + ref + ".");
            case INFO_REQUESTED -> new NotificationContent(claimant, "We need more information",
                    "Please answer the question on " + ref + " so we can continue.");
            case INFO_PROVIDED -> new NotificationContent(officer, "The claimant replied",
                    ref + " is ready for you to continue.");
            case PHOTO_ADDED -> officer == null ? null : new NotificationContent(officer, "New photo added",
                    "The claimant added a photo to " + ref + ".");
            case ASSIGNED -> new NotificationContent(officer, "A claim was assigned to you",
                    "Your manager assigned " + ref + " to you.");
            case SENT_BACK -> new NotificationContent(officer, "A manager sent a claim back",
                    "Open " + ref + " to see what to change.");
            case APPROVED -> new NotificationContent(claimant, "Your claim is approved",
                    "Open " + ref + " to see the approved amount.");
            case REJECTED -> new NotificationContent(claimant, "A decision was made on your claim",
                    "We could not approve " + ref + ". Open it to see why.");
            case SETTLED -> new NotificationContent(claimant, "Your claim is settled",
                    "Payment for " + ref + " is recorded.");
            case RESERVE_SET, SIGN_OFF_REQUESTED -> null;
        };
    }
}
