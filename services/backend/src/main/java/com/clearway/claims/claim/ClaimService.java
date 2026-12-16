package com.clearway.claims.claim;

import com.clearway.claims.claim.ClaimViews.ClaimDetail;
import com.clearway.claims.claim.ClaimViews.ClaimPage;
import com.clearway.claims.claim.ClaimViews.ClaimSummary;
import com.clearway.claims.claim.ClaimViews.OfficerView;
import com.clearway.claims.identity.AppUserRepository;
import com.clearway.claims.identity.CurrentUser;
import com.clearway.claims.identity.Role;
import com.clearway.claims.shared.ConflictException;
import com.clearway.claims.shared.InvalidRequestException;
import com.clearway.claims.shared.Market;
import com.clearway.claims.shared.NotFoundException;
import com.clearway.claims.shared.Outbox;
import java.time.Clock;
import java.time.Instant;
import java.time.Year;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BiConsumer;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@Service
class ClaimService {

    enum Assignment {
        ANY, MINE, UNASSIGNED
    }

    record QueueFilter(ClaimStatus status, ClaimType type, Market market, Assignment assignment, String search,
            int page, int size) {
    }

    private final ClaimRepository claims;
    private final ClaimHistoryRepository history;
    private final AppUserRepository users;
    private final PhotoStore photos;
    private final Outbox outbox;
    private final JsonMapper json;
    private final Clock clock = Clock.systemUTC();

    ClaimService(ClaimRepository claims, ClaimHistoryRepository history, AppUserRepository users, PhotoStore photos,
            Outbox outbox, JsonMapper json) {
        this.claims = claims;
        this.history = history;
        this.users = users;
        this.photos = photos;
        this.outbox = outbox;
        this.json = json;
    }

    @Transactional
    ClaimDetail submit(CurrentUser user, ClaimCommands.SubmitClaim command, UUID submissionKey) {
        var earlier = submissionKey == null ? Optional.<Claim>empty()
                : claims.findByClaimantIdAndSubmissionKey(user.id(), submissionKey);
        if (earlier.isPresent()) {
            return detail(earlier.get(), user);
        }
        Instant now = clock.instant();
        var claimant = users.getReferenceById(user.id());
        String reference = "CLM-%d-%06d".formatted(Year.now(clock).getValue(), claims.nextReferenceNumber());
        var claim = claims.saveAndFlush(new Claim(reference, claimant, command.type(),
                command.policyNumber().trim(), command.incidentDate(), command.incidentLocation().trim(),
                command.description().trim(), command.claimedAmount(), submissionKey, now));
        return record(claim, user, ClaimAction.SUBMITTED, null, now);
    }

    @Transactional(readOnly = true)
    List<ClaimSummary> mine(CurrentUser user) {
        return claims.findByClaimantIdOrderBySubmittedAtDesc(user.id()).stream()
                .map(claim -> ClaimSummary.of(claim, true)).toList();
    }

    @Transactional(readOnly = true)
    ClaimDetail get(CurrentUser user, UUID id) {
        return detail(findVisible(user, id), user);
    }

    @Transactional(readOnly = true)
    Optional<ClaimDetail> findByReference(CurrentUser user, String reference) {
        return claims.findByReference(reference).filter(claim -> isVisible(claim, user))
                .map(claim -> detail(claim, user));
    }

    @Transactional(readOnly = true)
    ClaimPage queue(CurrentUser user, QueueFilter filter) {
        Market market = user.market() != null ? user.market() : filter.market();
        Specification<Claim> spec = Specification.unrestricted();
        if (market != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("market"), market));
        }
        if (filter.status() != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("status"), filter.status()));
        }
        if (filter.type() != null) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("type"), filter.type()));
        }
        if (filter.assignment() == Assignment.MINE) {
            spec = spec.and((root, query, cb) -> cb.equal(root.get("officer").get("id"), user.id()));
        } else if (filter.assignment() == Assignment.UNASSIGNED) {
            spec = spec.and((root, query, cb) -> cb.isNull(root.get("officer")));
        }
        if (filter.search() != null && !filter.search().isBlank()) {
            String pattern = "%" + filter.search().trim().toLowerCase().replace("\\", "\\\\")
                    .replace("%", "\\%").replace("_", "\\_") + "%";
            spec = spec.and((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("reference")), pattern, '\\'),
                    cb.like(cb.lower(root.get("policyNumber")), pattern, '\\'),
                    cb.like(cb.lower(root.join("claimant").get("fullName")), pattern, '\\')));
        }
        // Oldest first: the claim that has waited longest is the next one to look at.
        var page = PageRequest.of(filter.page(), filter.size(), Sort.by("submittedAt").and(Sort.by("id")));
        return ClaimPage.of(claims.findAll(spec, page));
    }

    @Transactional
    ClaimDetail pickUp(CurrentUser user, UUID id, long version) {
        var claim = findVisible(user, id);
        claim.pickUp(users.getReferenceById(user.id()));
        requireVersion(claim, version);
        return save(claim, user, ClaimAction.PICKED_UP, null, clock.instant());
    }

    @Transactional
    ClaimDetail provideInformation(CurrentUser user, UUID id, String answer) {
        Instant now = clock.instant();
        var claim = findVisible(user, id);
        claim.provideInformation(answer, now);
        return save(claim, user, ClaimAction.INFO_PROVIDED, answer, now);
    }

    @Transactional
    ClaimDetail requestInformation(CurrentUser user, UUID id, ClaimCommands.RequestInformation command) {
        return decide(user, id, command.version(), ClaimAction.INFO_REQUESTED, command.question(),
                (claim, now) -> claim.requestInformation(command.question(), now));
    }

    @Transactional
    ClaimDetail setReserve(CurrentUser user, UUID id, ClaimCommands.SetReserve command) {
        return decide(user, id, command.version(), ClaimAction.RESERVE_SET, command.amount().toPlainString(),
                (claim, now) -> claim.setReserve(command.amount()));
    }

    @Transactional
    ClaimDetail approve(CurrentUser user, UUID id, ClaimCommands.Approve command) {
        Instant now = clock.instant();
        var claim = findAssigned(user, id, command.version());
        claim.approve(command.amount(), command.note(), now);
        boolean needsSignOff = claim.getStatus() == ClaimStatus.AWAITING_SIGN_OFF;
        return save(claim, user, needsSignOff ? ClaimAction.SIGN_OFF_REQUESTED : ClaimAction.APPROVED,
                needsSignOff ? command.amount().toPlainString() : command.note(), now);
    }

    @Transactional
    ClaimDetail signOff(CurrentUser user, UUID id, ClaimCommands.SignOff command) {
        Instant now = clock.instant();
        var claim = findVisible(user, id);
        requireVersion(claim, command.version());
        claim.signOff(now);
        return save(claim, user, ClaimAction.APPROVED, claim.getDecisionNote(), now);
    }

    @Transactional
    ClaimDetail sendBack(CurrentUser user, UUID id, ClaimCommands.SendBack command) {
        var claim = findVisible(user, id);
        requireVersion(claim, command.version());
        claim.sendBack();
        return save(claim, user, ClaimAction.SENT_BACK, command.reason(), clock.instant());
    }

    @Transactional
    ClaimDetail assign(CurrentUser user, UUID id, ClaimCommands.Assign command) {
        var claim = findVisible(user, id);
        requireVersion(claim, command.version());
        var officer = users.findById(command.officerId())
                .orElseThrow(() -> new InvalidRequestException("Choose a claims officer from the claim's market."));
        claim.assignTo(officer);
        return save(claim, user, ClaimAction.ASSIGNED, "To " + officer.getFullName() + ". " + command.reason(),
                clock.instant());
    }

    @Transactional(readOnly = true)
    List<OfficerView> officers(Market market) {
        return users.findByRoleAndMarketOrderByFullName(Role.OFFICER, market).stream()
                .map(officer -> new OfficerView(officer.getId(), officer.getFullName())).toList();
    }

    @Transactional
    ClaimDetail addPhoto(CurrentUser user, UUID id, String fileName, byte[] content) {
        Instant now = clock.instant();
        var claim = findVisible(user, id);
        claim.addPhoto();
        photos.save(id, fileName, content, now);
        return save(claim, user, ClaimAction.PHOTO_ADDED, null, now);
    }

    @Transactional(readOnly = true)
    PhotoStore.Photo photo(CurrentUser user, UUID id, UUID photoId) {
        findVisible(user, id);
        return photos.find(id, photoId);
    }

    @Transactional
    ClaimDetail reject(CurrentUser user, UUID id, ClaimCommands.Reject command) {
        return decide(user, id, command.version(), ClaimAction.REJECTED, command.reason(),
                (claim, now) -> claim.reject(command.reason(), now));
    }

    @Transactional
    ClaimDetail settle(CurrentUser user, UUID id, ClaimCommands.Settle command) {
        return decide(user, id, command.version(), ClaimAction.SETTLED, command.paymentReference(),
                (claim, now) -> claim.settle(command.paymentReference(), now));
    }

    /** Only the assigned officer may act, and only on the version they were looking at. */
    private ClaimDetail decide(CurrentUser user, UUID id, long version, ClaimAction action, String detail,
            BiConsumer<Claim, Instant> change) {
        Instant now = clock.instant();
        var claim = findAssigned(user, id, version);
        change.accept(claim, now);
        return save(claim, user, action, detail, now);
    }

    private Claim findAssigned(CurrentUser user, UUID id, long version) {
        var claim = findVisible(user, id);
        if (claim.getOfficer() == null || !claim.getOfficer().getId().equals(user.id())) {
            throw new ConflictException("Only the assigned officer can update this claim.");
        }
        requireVersion(claim, version);
        return claim;
    }

    private static void requireVersion(Claim claim, long version) {
        if (claim.getVersion() != version) {
            throw new ConflictException("This claim changed since you opened it. Reload it and try again.");
        }
    }

    private ClaimDetail save(Claim claim, CurrentUser user, ClaimAction action, String detail, Instant now) {
        return record(claims.saveAndFlush(claim), user, action, detail, now);
    }

    /** History and the outgoing event commit together with the claim itself. */
    private ClaimDetail record(Claim claim, CurrentUser user, ClaimAction action, String detail, Instant now) {
        history.saveAndFlush(new ClaimHistory(claim.getId(), action, user.name(), detail, now));
        if (action.isPublished()) {
            var event = new ClaimEvent(UUID.randomUUID(), action, claim.getId(), claim.getReference(),
                    claim.getClaimant().getId(), claim.getOfficer() == null ? null : claim.getOfficer().getId(),
                    now);
            outbox.add(event.eventId(), claim.getId().toString(), json.writeValueAsString(event));
        }
        return detail(claim, user);
    }

    private ClaimDetail detail(Claim claim, CurrentUser user) {
        return ClaimDetail.of(claim, photos.list(claim.getId()),
                history.findByClaimIdOrderByOccurredAt(claim.getId()), user.isClaimant());
    }

    /** Claims outside the user's reach look exactly like claims that do not exist. */
    private Claim findVisible(CurrentUser user, UUID id) {
        return claims.findById(id).filter(claim -> isVisible(claim, user))
                .orElseThrow(() -> new NotFoundException("Claim not found."));
    }

    private static boolean isVisible(Claim claim, CurrentUser user) {
        return user.isClaimant() ? claim.getClaimant().getId().equals(user.id())
                : user.canSeeMarket(claim.getMarket());
    }
}
