package com.clearway.claims.identity;

import com.clearway.claims.shared.Market;
import java.util.UUID;
import org.springframework.security.oauth2.jwt.Jwt;

/** The signed-in user, read from a verified token. */
public record CurrentUser(UUID id, String name, Role role, Market market) {

    public static CurrentUser from(Jwt jwt) {
        String market = jwt.getClaimAsString("market");
        return new CurrentUser(UUID.fromString(jwt.getSubject()), jwt.getClaimAsString("name"),
                Role.valueOf(jwt.getClaimAsString("role")), market == null ? null : Market.valueOf(market));
    }

    public boolean isClaimant() {
        return role == Role.CLAIMANT;
    }

    /** Managers see every market, officers only their own. */
    public boolean canSeeMarket(Market other) {
        return role == Role.MANAGER || market == other;
    }
}
