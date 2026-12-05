package io.github.cgz4526.workout.identity;

import java.time.OffsetDateTime;
import com.fasterxml.jackson.annotation.JsonIgnore;

public record UserAccount(String id, String username, @JsonIgnore String passwordHash,
                          String status, OffsetDateTime createdAt,
                          String displayName, String avatar) {
    public PublicUser publicUser() { return new PublicUser(id, username, displayName, avatar); }
    public record PublicUser(String id, String username, String displayName, String avatar) { }
    @Override public String toString() { return "UserAccount[id=" + id + "]"; }
}
