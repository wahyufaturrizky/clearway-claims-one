package com.clearway.claims.assistant;

import java.math.BigDecimal;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Pattern;

/** Checks that every figure in an answer was given to the model. An invented amount is the costliest mistake here. */
final class Figures {

    private static final Pattern FIGURE = Pattern.compile("\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?");
    private static final Pattern LIST_NUMBER = Pattern.compile("(?m)^\\s*\\d{1,2}[.)]\\s");

    private Figures() {
    }

    static Set<String> missingFrom(String evidence, String answer) {
        var known = find(evidence);
        var missing = new LinkedHashSet<String>();
        find(LIST_NUMBER.matcher(answer).replaceAll("")).stream().filter(figure -> !known.contains(figure))
                .forEach(figure -> missing.add(figure.toPlainString()));
        return missing;
    }

    /** "1,200.00" and "1200" are the same figure. */
    private static Set<BigDecimal> find(String text) {
        var found = new LinkedHashSet<BigDecimal>();
        var matcher = FIGURE.matcher(text);
        while (matcher.find()) {
            found.add(new BigDecimal(matcher.group().replace(",", "")).stripTrailingZeros());
        }
        return found;
    }
}
