package com.clearway.claims.identity;

import com.clearway.claims.shared.Market;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AppUserRepository extends JpaRepository<AppUser, UUID> {
    Optional<AppUser> findByEmailIgnoreCase(String email);

    List<AppUser> findByRoleAndMarketOrderByFullName(Role role, Market market);
}
