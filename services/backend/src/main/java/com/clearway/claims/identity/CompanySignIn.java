package com.clearway.claims.identity;

import com.clearway.claims.identity.SessionIssuer.Session;
import com.clearway.claims.shared.NotFoundException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Staff sign-in through any OpenID Connect provider, using the authorization code flow with PKCE. The browser only
 * ever holds a one-time code. This class redeems it, checks the identity and then issues the app's own session.
 */
@RestController
@RequestMapping("/api/auth/sso")
class CompanySignIn {

    private static final Logger log = LoggerFactory.getLogger(CompanySignIn.class);
    private static final ParameterizedTypeReference<Map<String, Object>> JSON = new ParameterizedTypeReference<>() {
    };

    @ConfigurationProperties("app.sso")
    record Settings(String issuer, String clientId, String clientSecret, String redirectUri, String name) {
    }

    /** What the browser needs to start. Everything except `enabled` is null while company sign-in is off. */
    record Start(boolean enabled, String name, String authorizationEndpoint, String clientId, String redirectUri) {
    }

    record Finish(@NotBlank String code, @NotBlank String codeVerifier, @NotBlank String nonce) {
    }

    private record Provider(String authorizationEndpoint, String tokenEndpoint, String keys) {
    }

    private final Settings settings;
    private final AppUserRepository users;
    private final SessionIssuer sessions;
    private final RestClient http;
    private volatile Provider provider;

    CompanySignIn(Settings settings, AppUserRepository users, SessionIssuer sessions) {
        this.settings = settings;
        this.users = users;
        this.sessions = sessions;
        var requests = new SimpleClientHttpRequestFactory();
        requests.setConnectTimeout(3_000);
        requests.setReadTimeout(5_000);
        this.http = RestClient.builder().requestFactory(requests).build();
    }

    @GetMapping
    Start start() {
        if (settings.issuer().isBlank()) {
            return new Start(false, null, null, null, null);
        }
        try {
            return new Start(true, settings.name(), provider().authorizationEndpoint(), settings.clientId(),
                    settings.redirectUri());
        } catch (RestClientException e) {
            // Password sign-in must keep working while the provider is unreachable.
            log.warn("Company sign-in is unavailable: {}", e.toString());
            return new Start(false, null, null, null, null);
        }
    }

    @PostMapping
    Session finish(@Valid @RequestBody Finish request) {
        if (settings.issuer().isBlank()) {
            throw new NotFoundException("Company sign-in is not set up.");
        }
        Jwt identity = verify(redeem(request), request.nonce());
        // An unverified address could belong to anybody, so it must never match a staff account.
        if (!Boolean.TRUE.equals(identity.getClaimAsBoolean("email_verified"))) {
            throw new BadCredentialsException("Your company account has no verified email address.");
        }
        return users.findByEmailIgnoreCase(identity.getClaimAsString("email"))
                .filter(user -> user.getRole() != Role.CLAIMANT).map(sessions::issue)
                .orElseThrow(() -> new BadCredentialsException("Your company account has no access to claims."));
    }

    private String redeem(Finish request) {
        var form = new LinkedMultiValueMap<String, String>();
        form.add("grant_type", "authorization_code");
        form.add("code", request.code());
        form.add("code_verifier", request.codeVerifier());
        form.add("redirect_uri", settings.redirectUri());
        form.add("client_id", settings.clientId());
        if (!settings.clientSecret().isBlank()) {
            form.add("client_secret", settings.clientSecret());
        }
        var tokens = http.post().uri(provider().tokenEndpoint()).contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form).retrieve().body(JSON);
        if (tokens == null || !(tokens.get("id_token") instanceof String token)) {
            throw new BadCredentialsException("Company sign-in did not return an identity.");
        }
        return token;
    }

    private Jwt verify(String token, String nonce) {
        var decoder = NimbusJwtDecoder.withJwkSetUri(provider().keys()).build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(settings.issuer()),
                new JwtClaimValidator<List<String>>("aud",
                        audience -> audience != null && audience.contains(settings.clientId())),
                new JwtClaimValidator<String>("nonce", nonce::equals)));
        return decoder.decode(token);
    }

    private Provider provider() {
        if (provider == null) {
            var document = http.get().uri(settings.issuer() + "/.well-known/openid-configuration").retrieve()
                    .body(JSON);
            provider = new Provider((String) document.get("authorization_endpoint"),
                    (String) document.get("token_endpoint"), (String) document.get("jwks_uri"));
        }
        return provider;
    }

    @ExceptionHandler({RestClientException.class, JwtException.class})
    ProblemDetail failed(Exception e) {
        log.warn("Company sign-in failed: {}", e.toString());
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, "Company sign-in failed. Please try again.");
    }

    @ExceptionHandler
    ProblemDetail refused(BadCredentialsException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, e.getMessage());
    }
}
