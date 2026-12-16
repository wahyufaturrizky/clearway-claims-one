package com.clearway.claims.identity;

import com.clearway.claims.shared.Market;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import java.math.BigDecimal;
import java.util.UUID;

@Entity
public class AppUser {

    @Id
    private UUID id;
    private String email;
    private String passwordHash;
    private String fullName;
    @Enumerated(EnumType.STRING)
    private Role role;
    @Enumerated(EnumType.STRING)
    private Market market;
    private BigDecimal approvalLimit;

    protected AppUser() {
    }

    public AppUser(UUID id, String email, String passwordHash, String fullName, Role role, Market market,
            BigDecimal approvalLimit) {
        this.id = id;
        this.email = email;
        this.passwordHash = passwordHash;
        this.fullName = fullName;
        this.role = role;
        this.market = market;
        this.approvalLimit = approvalLimit;
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof AppUser user && id.equals(user.getId());
    }

    @Override
    public int hashCode() {
        return id.hashCode();
    }

    public UUID getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    String getPasswordHash() {
        return passwordHash;
    }

    public String getFullName() {
        return fullName;
    }

    public Role getRole() {
        return role;
    }

    /** The most an officer may approve alone, in their market's currency. */
    public BigDecimal getApprovalLimit() {
        return approvalLimit;
    }

    /** Null for managers, who work across every market. */
    public Market getMarket() {
        return market;
    }
}
