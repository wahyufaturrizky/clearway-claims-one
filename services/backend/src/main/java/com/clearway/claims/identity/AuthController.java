package com.clearway.claims.identity;

import com.clearway.claims.identity.SessionIssuer.Session;
import com.clearway.claims.shared.RateLimiter;
import com.clearway.claims.shared.TooManyRequestsException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
class AuthController {

    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final Duration ATTEMPT_WINDOW = Duration.ofMinutes(15);

    record LoginRequest(@NotBlank @Size(max = 255) String email, @NotBlank String password) {
    }

    private final AppUserRepository users;
    private final PasswordEncoder passwords;
    private final SessionIssuer sessions;
    private final RateLimiter limiter;
    private final String unknownUserHash;

    AuthController(AppUserRepository users, PasswordEncoder passwords, SessionIssuer sessions,
            RateLimiter limiter) {
        this.users = users;
        this.passwords = passwords;
        this.sessions = sessions;
        this.limiter = limiter;
        this.unknownUserHash = passwords.encode(UUID.randomUUID().toString());
    }

    @PostMapping("/login")
    Session login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        // Counting per address as well means a stranger cannot lock somebody else out.
        String bucket = "login:" + email + ":" + http.getRemoteAddr();
        if (limiter.count(bucket, ATTEMPT_WINDOW) >= MAX_FAILED_ATTEMPTS) {
            throw new TooManyRequestsException("Too many failed attempts. Try again in 15 minutes.");
        }
        AppUser user = users.findByEmailIgnoreCase(email).orElse(null);
        // Always check a hash, so response time does not reveal whether an email exists.
        boolean matches = passwords.matches(request.password(),
                user == null ? unknownUserHash : user.getPasswordHash());
        if (user == null || !matches) {
            limiter.record(bucket);
            throw new BadCredentialsException("Email or password is incorrect.");
        }
        return sessions.issue(user);
    }

    @ExceptionHandler
    ProblemDetail badCredentials(BadCredentialsException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, e.getMessage());
    }
}
