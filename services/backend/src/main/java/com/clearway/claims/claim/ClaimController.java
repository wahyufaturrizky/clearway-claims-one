package com.clearway.claims.claim;

import com.clearway.claims.claim.ClaimService.Assignment;
import com.clearway.claims.claim.ClaimService.QueueFilter;
import com.clearway.claims.claim.ClaimViews.ClaimDetail;
import com.clearway.claims.claim.ClaimViews.ClaimPage;
import com.clearway.claims.claim.ClaimViews.ClaimSummary;
import com.clearway.claims.claim.ClaimViews.OfficerView;
import com.clearway.claims.identity.CurrentUser;
import com.clearway.claims.shared.Market;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/claims")
class ClaimController {

    private final ClaimService service;

    ClaimController(ClaimService service) {
        this.service = service;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('CLAIMANT')")
    ClaimDetail submit(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ClaimCommands.SubmitClaim command,
            @RequestHeader(name = "Idempotency-Key", required = false) UUID submissionKey) {
        var user = CurrentUser.from(jwt);
        try {
            return service.submit(user, command, submissionKey);
        } catch (DataIntegrityViolationException e) {
            if (submissionKey == null) {
                throw e;
            }
            // Two copies of one request arrived together. The other one won, so return its claim.
            return service.submit(user, command, submissionKey);
        }
    }

    @PostMapping(path = "/{id}/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasRole('CLAIMANT')")
    ClaimDetail addPhoto(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @RequestPart MultipartFile file)
            throws IOException {
        return service.addPhoto(CurrentUser.from(jwt), id, file.getOriginalFilename(), file.getBytes());
    }

    @GetMapping("/{id}/photos/{photoId}")
    @ApiResponse(responseCode = "200", content = @Content(mediaType = "image/*",
            schema = @Schema(type = "string", format = "binary")))
    ResponseEntity<byte[]> photo(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @PathVariable UUID photoId) {
        var photo = service.photo(CurrentUser.from(jwt), id, photoId);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(photo.contentType()))
                .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePrivate()).body(photo.content());
    }

    @GetMapping("/officers")
    @PreAuthorize("hasRole('MANAGER')")
    List<OfficerView> officers(@RequestParam Market market) {
        return service.officers(market);
    }

    @PostMapping("/{id}/assign")
    @PreAuthorize("hasRole('MANAGER')")
    ClaimDetail assign(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.Assign command) {
        return service.assign(CurrentUser.from(jwt), id, command);
    }

    @PostMapping("/{id}/sign-off")
    @PreAuthorize("hasRole('MANAGER')")
    ClaimDetail signOff(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.SignOff command) {
        return service.signOff(CurrentUser.from(jwt), id, command);
    }

    @PostMapping("/{id}/send-back")
    @PreAuthorize("hasRole('MANAGER')")
    ClaimDetail sendBack(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.SendBack command) {
        return service.sendBack(CurrentUser.from(jwt), id, command);
    }

    @GetMapping("/mine")
    @PreAuthorize("hasRole('CLAIMANT')")
    List<ClaimSummary> mine(@AuthenticationPrincipal Jwt jwt) {
        return service.mine(CurrentUser.from(jwt));
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('OFFICER', 'MANAGER')")
    ClaimPage queue(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) ClaimStatus status,
            @RequestParam(required = false) ClaimType type, @RequestParam(required = false) Market market,
            @RequestParam(defaultValue = "ANY") Assignment assignment,
            @RequestParam(required = false) String search, @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return service.queue(CurrentUser.from(jwt),
                new QueueFilter(status, type, market, assignment, search, page, size));
    }

    @GetMapping("/{id}")
    ClaimDetail get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return service.get(CurrentUser.from(jwt), id);
    }

    @PostMapping("/{id}/information")
    @PreAuthorize("hasRole('CLAIMANT')")
    ClaimDetail provideInformation(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.ProvideInformation command) {
        return service.provideInformation(CurrentUser.from(jwt), id, command.answer().trim());
    }

    @PostMapping("/{id}/pick-up")
    @PreAuthorize("hasRole('OFFICER')")
    ClaimDetail pickUp(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.PickUp command) {
        return service.pickUp(CurrentUser.from(jwt), id, command.version());
    }

    @PostMapping("/{id}/information-requests")
    @PreAuthorize("hasRole('OFFICER')")
    ClaimDetail requestInformation(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.RequestInformation command) {
        return service.requestInformation(CurrentUser.from(jwt), id, command);
    }

    @PutMapping("/{id}/reserve")
    @PreAuthorize("hasRole('OFFICER')")
    ClaimDetail setReserve(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.SetReserve command) {
        return service.setReserve(CurrentUser.from(jwt), id, command);
    }

    @PostMapping("/{id}/approve")
    @PreAuthorize("hasRole('OFFICER')")
    ClaimDetail approve(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.Approve command) {
        return service.approve(CurrentUser.from(jwt), id, command);
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize("hasRole('OFFICER')")
    ClaimDetail reject(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.Reject command) {
        return service.reject(CurrentUser.from(jwt), id, command);
    }

    @PostMapping("/{id}/settle")
    @PreAuthorize("hasRole('OFFICER')")
    ClaimDetail settle(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
            @Valid @RequestBody ClaimCommands.Settle command) {
        return service.settle(CurrentUser.from(jwt), id, command);
    }
}
