package com.clearway.claims.assistant;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;

/**
 * Finds the guide sections that fit a question. It ranks by words (BM25) and by meaning (embeddings) and merges both
 * rankings. Without an embedding model it ranks by words alone. A few dozen sections fit in memory. Thousands would
 * belong in PostgreSQL with pgvector.
 */
@Component
class GuideSearch {

    /** One section of a guide, small enough to show as a source. */
    record Passage(String guide, String section, boolean staffOnly, String text) {
    }

    private static final Set<String> COMMON = Set.of(("a about after am an and any are as at be been by can could did "
            + "do does for from get give had has have how i if in is it its long me much my need of on or our "
            + "please should so some tell that the their them then there they this to up us was we what when where "
            + "which who why will with would you your").split(" "));
    /** Keeps one ranking's first place from outweighing agreement between both. The usual value. */
    private static final int FUSION = 60;

    private final ModelGateway gateway;
    private final List<Passage> passages;
    private final List<Map<String, Integer>> words;
    private final Map<String, Integer> spread = new HashMap<>();
    private final double averageLength;
    private volatile List<float[]> vectors;

    GuideSearch(ModelGateway gateway) {
        this.gateway = gateway;
        this.passages = load();
        this.words = passages.stream().map(passage -> count(passage.section() + " " + passage.section() + " "
                + passage.guide() + " " + passage.text())).toList();
        words.forEach(section -> section.keySet().forEach(word -> spread.merge(word, 1, Integer::sum)));
        this.averageLength = words.stream().mapToInt(GuideSearch::length).average().orElse(1);
    }

    /** Filtered by audience before ranking, so a claimant's question can never reach a staff section. */
    List<Passage> find(String question, boolean staff, int limit) {
        List<Integer> allowed = IntStream.range(0, passages.size()).boxed()
                .filter(i -> staff || !passages.get(i).staffOnly()).toList();
        var asked = count(question).keySet();
        var byWords = new HashMap<Integer, Double>();
        for (int i : allowed) {
            double score = wordScore(asked, i);
            if (score > 0) {
                byWords.put(i, score);
            }
        }
        var merged = new HashMap<Integer, Double>();
        addRanking(merged, byWords);
        addRanking(merged, meaningScores(question, allowed));
        return merged.entrySet().stream().sorted(Map.Entry.<Integer, Double>comparingByValue().reversed())
                .limit(limit).map(entry -> passages.get(entry.getKey())).toList();
    }

    /** True when most of the question's words appear in one section, which makes it safe to quote unread. */
    boolean answers(String question, Passage passage) {
        var asked = count(question).keySet();
        var known = words.get(passages.indexOf(passage)).keySet();
        long shared = asked.stream().filter(known::contains).count();
        return shared > 0 && shared * 2 >= asked.size();
    }

    private double wordScore(Set<String> asked, int index) {
        var section = words.get(index);
        double score = 0;
        for (String word : asked) {
            int times = section.getOrDefault(word, 0);
            if (times > 0) {
                int found = spread.get(word);
                double rarity = Math.log(1 + (passages.size() - found + 0.5) / (found + 0.5));
                score += rarity * times * 2.2 / (times + 1.2 * (0.25 + 0.75 * length(section) / averageLength));
            }
        }
        return score;
    }

    private Map<Integer, Double> meaningScores(String question, List<Integer> allowed) {
        if (vectors == null) {
            // nomic-embed-text expects these prefixes. Other models treat them as ordinary words.
            vectors = gateway.embed(passages.stream()
                    .map(passage -> "search_document: " + passage.section() + ". " + passage.text()).toList())
                    .orElse(null);
        }
        var query = vectors == null ? null
                : gateway.embed(List.of("search_query: " + question)).map(List::getFirst).orElse(null);
        if (query == null) {
            return Map.of();
        }
        return allowed.stream().collect(Collectors.toMap(i -> i, i -> cosine(query, vectors.get(i))));
    }

    private static void addRanking(Map<Integer, Double> merged, Map<Integer, Double> scores) {
        var ranked = scores.entrySet().stream()
                .sorted(Map.Entry.<Integer, Double>comparingByValue(Comparator.reverseOrder())).toList();
        for (int rank = 0; rank < ranked.size(); rank++) {
            merged.merge(ranked.get(rank).getKey(), 1.0 / (FUSION + rank + 1), Double::sum);
        }
    }

    private static double cosine(float[] a, float[] b) {
        double dot = 0;
        double sizeA = 0;
        double sizeB = 0;
        for (int i = 0; i < a.length; i++) {
            dot += a[i] * b[i];
            sizeA += a[i] * a[i];
            sizeB += b[i] * b[i];
        }
        return dot / (Math.sqrt(sizeA) * Math.sqrt(sizeB) + 1e-9);
    }

    private static int length(Map<String, Integer> section) {
        return section.values().stream().mapToInt(Integer::intValue).sum();
    }

    private static Map<String, Integer> count(String text) {
        return Arrays.stream(text.toLowerCase(Locale.ROOT).split("[^a-z0-9]+"))
                .filter(word -> word.length() > 1 && !COMMON.contains(word)).map(GuideSearch::stem)
                .collect(Collectors.toMap(word -> word, word -> 1, Integer::sum));
    }

    /** Enough to match "photos" with "photo" and "approval" with "approve". */
    private static String stem(String word) {
        for (String ending : List.of("ting", "ted", "ing", "ed", "es", "al", "s")) {
            if (word.endsWith(ending) && word.length() - ending.length() >= 4) {
                String cut = word.substring(0, word.length() - ending.length());
                return cut.endsWith("e") ? cut.substring(0, cut.length() - 1) : cut;
            }
        }
        return word.length() > 4 && word.endsWith("e") ? word.substring(0, word.length() - 1) : word;
    }

    private static List<Passage> load() {
        try {
            var found = new ArrayList<Passage>();
            for (Resource file : new PathMatchingResourcePatternResolver().getResources("classpath:knowledge/*.md")) {
                String[] parts = file.getContentAsString(StandardCharsets.UTF_8).split("(?m)^## ");
                String guide = parts[0].lines().findFirst().orElseThrow().substring(2).strip();
                boolean staffOnly = !parts[0].contains("audience: everyone");
                for (int i = 1; i < parts.length; i++) {
                    int end = parts[i].indexOf('\n');
                    found.add(new Passage(guide, parts[i].substring(0, end).strip(), staffOnly,
                            parts[i].substring(end).strip()));
                }
            }
            return List.copyOf(found);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
