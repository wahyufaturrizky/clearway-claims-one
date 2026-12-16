package com.clearway.claims.claim;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

interface ClaimRepository extends JpaRepository<Claim, UUID>, JpaSpecificationExecutor<Claim> {

    @Query(value = "SELECT nextval('claim_reference_seq')", nativeQuery = true)
    long nextReferenceNumber();

    Optional<Claim> findByClaimantIdAndSubmissionKey(UUID claimantId, UUID submissionKey);

    Optional<Claim> findByReference(String reference);

    @EntityGraph(attributePaths = {"claimant", "officer"})
    List<Claim> findByClaimantIdOrderBySubmittedAtDesc(UUID claimantId);

    @Override
    @EntityGraph(attributePaths = {"claimant", "officer"})
    Page<Claim> findAll(Specification<Claim> spec, Pageable pageable);
}
