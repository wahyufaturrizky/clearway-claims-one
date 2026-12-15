package com.clearway.claims.shared;

import java.time.ZoneId;

public enum Market {
    SG("SGD", "Asia/Singapore"),
    HK("HKD", "Asia/Hong_Kong"),
    AU("AUD", "Australia/Sydney"),
    ID("IDR", "Asia/Jakarta"),
    TH("THB", "Asia/Bangkok"),
    MY("MYR", "Asia/Kuala_Lumpur");

    private final String currency;
    private final ZoneId zone;

    Market(String currency, String zone) {
        this.currency = currency;
        this.zone = ZoneId.of(zone);
    }

    public String currency() {
        return currency;
    }

    public ZoneId zone() {
        return zone;
    }
}
