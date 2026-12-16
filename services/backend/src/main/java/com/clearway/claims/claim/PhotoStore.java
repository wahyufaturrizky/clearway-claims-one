package com.clearway.claims.claim;

import com.clearway.claims.claim.ClaimViews.PhotoView;
import com.clearway.claims.shared.InvalidRequestException;
import com.clearway.claims.shared.NotFoundException;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Keeps photos in the database, so a photo and its claim are saved together and need no extra service. The browser
 * shrinks them to about 300 KB first. With real volume this class would write to object storage instead.
 */
@Component
class PhotoStore {

    record Photo(String contentType, byte[] content) {
    }

    private final JdbcClient jdbc;

    PhotoStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    void save(UUID claimId, String fileName, byte[] content, Instant now) {
        String name = fileName == null || fileName.isBlank() ? "photo" : fileName.strip();
        jdbc.sql("""
                INSERT INTO claim_photo (id, claim_id, file_name, content_type, content, uploaded_at)
                VALUES (?, ?, ?, ?, ?, ?)""")
                .params(UUID.randomUUID(), claimId, name.substring(0, Math.min(name.length(), 120)),
                        imageType(content), content, Timestamp.from(now))
                .update();
    }

    List<PhotoView> list(UUID claimId) {
        return jdbc.sql("SELECT id, file_name, uploaded_at FROM claim_photo WHERE claim_id = ? ORDER BY uploaded_at")
                .param(claimId)
                .query((row, i) -> new PhotoView(row.getObject("id", UUID.class), row.getString("file_name"),
                        row.getTimestamp("uploaded_at").toInstant()))
                .list();
    }

    Photo find(UUID claimId, UUID photoId) {
        return jdbc.sql("SELECT content_type, content FROM claim_photo WHERE claim_id = ? AND id = ?")
                .params(claimId, photoId).query((row, i) -> new Photo(row.getString(1), row.getBytes(2)))
                .optional().orElseThrow(() -> new NotFoundException("Photo not found."));
    }

    /** Reads the type from the bytes. The name and type sent by the browser could say anything. */
    static String imageType(byte[] content) {
        if (startsWith(content, 0, new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF})) {
            return "image/jpeg";
        }
        if (startsWith(content, 0, new byte[] {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A})) {
            return "image/png";
        }
        if (startsWith(content, 0, "RIFF".getBytes(StandardCharsets.US_ASCII))
                && startsWith(content, 8, "WEBP".getBytes(StandardCharsets.US_ASCII))) {
            return "image/webp";
        }
        throw new InvalidRequestException("Choose a JPEG, PNG or WebP photo.");
    }

    private static boolean startsWith(byte[] content, int offset, byte[] expected) {
        if (content.length < offset + expected.length) {
            return false;
        }
        for (int i = 0; i < expected.length; i++) {
            if (content[offset + i] != expected[i]) {
                return false;
            }
        }
        return true;
    }
}
