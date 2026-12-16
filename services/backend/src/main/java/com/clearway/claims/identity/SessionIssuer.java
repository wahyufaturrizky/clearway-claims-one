package com.clearway.claims.identity;

import com.clearway.claims.shared.Market;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Component;

/** Creates the app's own token. Password and company sign-in both end here, so the rest of the API sees one kind. */
@Component
class SessionIssuer {

    record UserView(UUID id, String name, String email, Role role, Market market, String currency,
            BigDecimal approvalLimit) {
    }

    record Session(String token, Instant expiresAt, UserView user) {
    }

    private final JwtEncoder encoder;
    private final Duration ttl;

    SessionIssuer(JwtEncoder encoder, @Value("${app.jwt.ttl}") Duration ttl) {
        this.encoder = encoder;
        this.ttl = ttl;
    }

    Session issue(AppUser user) {
        Instant now = Instant.now();
        Instant expiresAt = now.plus(ttl);
        var claims = JwtClaimsSet.builder().subject(user.getId().toString()).issuedAt(now).expiresAt(expiresAt)
                .claim("name", user.getFullName()).claim("role", user.getRole().name());
        Market market = user.getMarket();
        if (market != null) {
            claims.claim("market", market.name());
        }
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        String token = encoder.encode(JwtEncoderParameters.from(header, claims.build())).getTokenValue();
        return new Session(token, expiresAt, new UserView(user.getId(), user.getFullName(), user.getEmail(),
                user.getRole(), market, market == null ? null : market.currency(),
                user.getRole() == Role.OFFICER ? user.getApprovalLimit() : null));
    }
}
