package com.clearway.claims.identity;

import com.clearway.claims.shared.Market;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
class AuthController {

    record LoginRequest(@NotBlank String email, @NotBlank String password) {
    }

    record UserView(UUID id, String name, String email, Role role, Market market, String currency) {
    }

    record LoginResponse(String token, Instant expiresAt, UserView user) {
    }

    private final AppUserRepository users;
    private final PasswordEncoder passwords;
    private final JwtEncoder encoder;
    private final Duration ttl;
    private final String unknownUserHash;

    AuthController(AppUserRepository users, PasswordEncoder passwords, JwtEncoder encoder,
            @Value("${app.jwt.ttl}") Duration ttl) {
        this.users = users;
        this.passwords = passwords;
        this.encoder = encoder;
        this.ttl = ttl;
        this.unknownUserHash = passwords.encode(UUID.randomUUID().toString());
    }

    @PostMapping("/login")
    LoginResponse login(@Valid @RequestBody LoginRequest request) {
        AppUser user = users.findByEmailIgnoreCase(request.email().trim()).orElse(null);
        // Always check a hash, so response time does not reveal whether an email exists.
        boolean matches = passwords.matches(request.password(),
                user == null ? unknownUserHash : user.getPasswordHash());
        if (user == null || !matches) {
            throw new BadCredentialsException("Email or password is incorrect.");
        }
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
        return new LoginResponse(token, expiresAt, new UserView(user.getId(), user.getFullName(), user.getEmail(),
                user.getRole(), market, market == null ? null : market.currency()));
    }

    @ExceptionHandler
    ProblemDetail badCredentials(BadCredentialsException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, e.getMessage());
    }
}
