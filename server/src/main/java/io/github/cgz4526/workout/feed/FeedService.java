package io.github.cgz4526.workout.feed;

import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import io.github.cgz4526.workout.restpush.RestPushService;
import io.github.cgz4526.workout.shared.ApiFailure;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class FeedService {

    private static final int MAX_CONTENT_LENGTH = 1000;
    private static final int MAX_COMMENT_LENGTH = 500;
    private static final int MAX_MEDIA_BYTES = 2 * 1024 * 1024;
    private static final Set<String> ALLOWED_EMOJIS = Set.of("❤️", "💪", "🔥", "👏", "🥰");
    private static final Set<String> ALLOWED_MOODS = Set.of("🔥", "💪", "🥤", "🥗", "😴", "💕", "✨", "🫶");
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of("image/jpeg", "image/png", "image/webp");

    private final FeedMapper db;
    private final JsonMapper json;
    private final RestPushService push;

    public FeedService(FeedMapper db, JsonMapper json, RestPushService push) {
        this.db = db;
        this.json = json;
        this.push = push;
    }

    public record AuthorView(String id, String username, String displayName, String avatar) {}

    public record CommentView(String id, AuthorView author, String content, String createdAt) {}

    public record ReactionSummary(String emoji, int count, boolean reacted) {}

    public record WorkoutSnapshotView(
            String title,
            String trainingType,
            int durationSeconds,
            double volumeKg,
            int workingSets,
            int exerciseCount,
            Double distanceKm,
            String localDate
    ) {}

    public record PostView(
            String id,
            AuthorView author,
            String kind,
            String sessionId,
            String content,
            WorkoutSnapshotView workout,
            List<String> mediaIds,
            List<CommentView> comments,
            List<ReactionSummary> reactions,
            String createdAt
    ) {}

    public record FeedPage(List<PostView> items, String nextCursor) {}

    public record CoupleMemberView(
            String id,
            String username,
            String displayName,
            String avatar,
            String moodEmoji,
            String moodText,
            String moodUpdatedAt,
            boolean trainedToday
    ) {}

    public record WorkoutSetDetailView(
            Double weightKg,
            Integer reps,
            boolean completed,
            boolean warmup,
            Double rpe
    ) {}

    public record WorkoutExerciseDetailView(
            String name,
            List<WorkoutSetDetailView> sets
    ) {}

    public record WorkoutDetailView(
            String postId,
            AuthorView author,
            String title,
            String trainingType,
            String localDate,
            int durationSeconds,
            Double distanceKm,
            double volumeKg,
            int workingSets,
            String notes,
            List<WorkoutExerciseDetailView> exercises
    ) {}

    public record CoupleHeaderView(
            String localDate,
            List<CoupleMemberView> members,
            FeedMapper.WeeklySummaryRow weekly
    ) {}

    @Transactional
    public void publishWorkoutCard(String userId, String sessionId, JsonNode sessionNode) {
        String title = nullableText(sessionNode, "templateName");
        String typeRaw = nullableText(sessionNode, "type");
        String type = typeRaw == null || typeRaw.isBlank() ? "STRENGTH" : typeRaw;
        if (title == null || title.isBlank()) {
            title = "AEROBIC".equals(type) ? "有氧训练" : "自由训练";
        }
        int duration = Math.max(0, intOrZero(sessionNode.path("durationSeconds")));
        if (duration < 60 && !"AEROBIC".equals(type)) return;

        String localDate = Optional.ofNullable(nullableText(sessionNode, "localDate")).orElse("");
        Double distanceKm = sessionNode.path("distanceKm").isNumber() ? sessionNode.path("distanceKm").asDouble() : null;

        int exerciseCount = 0;
        int workingSets = 0;
        double volumeKg = 0;
        for (var ex : sessionNode.path("exercises")) {
            int exWorking = 0;
            for (var set : ex.path("sets")) {
                var compNode = set.path("completed");
                var warmNode = set.path("warmup");
                boolean completed = compNode.isBoolean() && compNode.asBoolean();
                boolean warmup = warmNode.isBoolean() && warmNode.asBoolean();
                if (completed && !warmup) {
                    exWorking++;
                    double w = set.path("weightKg").isNumber() ? set.path("weightKg").asDouble() : 0;
                    int r = intOrZero(set.path("reps"));
                    if (w > 0 && r > 0) volumeKg += w * r;
                }
            }
            if (exWorking > 0) {
                exerciseCount++;
                workingSets += exWorking;
            }
        }

        var snapshot = new WorkoutSnapshotView(
                title,
                type,
                duration,
                Math.round(volumeKg * 10.0) / 10.0,
                workingSets,
                exerciseCount,
                distanceKm,
                localDate
        );
        int inserted = db.insertWorkoutPost(
                UUID.randomUUID().toString(),
                userId,
                sessionId,
                json.writeValueAsString(snapshot)
        );
        if (inserted > 0) {
            String actor = actorName(userId);
            int mins = Math.max(1, Math.round(duration / 60f));
            String summary = title + " · " + mins + " 分钟";
            push.notifyOtherUsers(userId, actor + " 完成了训练", summary, "feed", "feed-workout-" + sessionId);
        }
    }

    public FeedPage list(String viewerId, int limit, String cursor) {
        if (limit < 1 || limit > 50) throw new ApiFailure(422, "INVALID_LIMIT");
        OffsetDateTime before = null;
        String beforeId = null;
        if (cursor != null && !cursor.isBlank()) {
            try {
                String[] bits = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8).split("\\|", -1);
                if (bits.length != 2) throw new IllegalArgumentException();
                before = OffsetDateTime.parse(bits[0]);
                beforeId = uuid(bits[1], "INVALID_CURSOR");
            } catch (Exception ex) {
                throw new ApiFailure(422, "INVALID_CURSOR");
            }
        }

        List<FeedMapper.PostRow> rows = db.listPosts(before, beforeId, limit + 1);
        String nextCursor = null;
        if (rows.size() > limit) {
            var last = rows.get(limit - 1);
            nextCursor = Base64.getUrlEncoder().withoutPadding()
                    .encodeToString((last.createdAt() + "|" + last.id()).getBytes(StandardCharsets.UTF_8));
            rows = rows.subList(0, limit);
        }
        if (rows.isEmpty()) return new FeedPage(List.of(), null);

        List<String> postIds = rows.stream().map(FeedMapper.PostRow::id).toList();
        Map<String, List<String>> mediaMap = new HashMap<>();
        for (var m : db.listMediaForPosts(postIds)) {
            mediaMap.computeIfAbsent(m.postId(), k -> new ArrayList<>()).add(m.id());
        }

        Map<String, List<CommentView>> commentMap = new HashMap<>();
        for (var c : db.listCommentsForPosts(postIds)) {
            commentMap.computeIfAbsent(c.postId(), k -> new ArrayList<>()).add(
                    new CommentView(
                            c.id(),
                            new AuthorView(c.authorId(), c.authorUsername(), c.authorDisplayName(), c.authorAvatar()),
                            c.content(),
                            c.createdAt()
                    )
            );
        }

        Map<String, Map<String, List<String>>> reactionUsers = new HashMap<>();
        for (var r : db.listReactionsForPosts(postIds)) {
            reactionUsers
                    .computeIfAbsent(r.postId(), k -> new LinkedHashMap<>())
                    .computeIfAbsent(r.emoji(), k -> new ArrayList<>())
                    .add(r.userId());
        }

        List<PostView> views = new ArrayList<>(rows.size());
        for (var row : rows) {
            WorkoutSnapshotView workout = null;
            if (row.workoutSnapshot() != null && !row.workoutSnapshot().isBlank()) {
                try {
                    workout = json.readValue(row.workoutSnapshot(), WorkoutSnapshotView.class);
                } catch (Exception ignored) { }
            }
            Map<String, List<String>> byEmoji = reactionUsers.getOrDefault(row.id(), Map.of());
            List<ReactionSummary> reactions = new ArrayList<>();
            for (var entry : byEmoji.entrySet()) {
                reactions.add(new ReactionSummary(
                        entry.getKey(),
                        entry.getValue().size(),
                        entry.getValue().contains(viewerId)
                ));
            }
            views.add(new PostView(
                    row.id(),
                    new AuthorView(row.authorId(), row.authorUsername(), row.authorDisplayName(), row.authorAvatar()),
                    row.kind(),
                    row.sessionId(),
                    row.content(),
                    workout,
                    mediaMap.getOrDefault(row.id(), List.of()),
                    commentMap.getOrDefault(row.id(), List.of()),
                    reactions,
                    row.createdAt()
            ));
        }

        return new FeedPage(views, nextCursor);
    }

    @Transactional
    public String uploadMedia(String uploaderId, String contentType, byte[] data) {
        if (contentType == null || !ALLOWED_CONTENT_TYPES.contains(contentType.toLowerCase(Locale.ROOT))) {
            throw new ApiFailure(422, "INVALID_IMAGE_TYPE");
        }
        if (data == null || data.length == 0 || data.length > MAX_MEDIA_BYTES) {
            throw new ApiFailure(422, "INVALID_IMAGE_SIZE");
        }
        String id = UUID.randomUUID().toString();
        db.insertMedia(id, uploaderId, contentType.toLowerCase(Locale.ROOT), data);
        return id;
    }

    public FeedMapper.MediaDataRow getMedia(String mediaId) {
        uuid(mediaId, "MEDIA_NOT_FOUND");
        var row = db.findMedia(mediaId);
        if (row == null) throw new ApiFailure(404, "MEDIA_NOT_FOUND");
        return row;
    }

    @Transactional
    public PostView createPost(String authorId, String content, List<String> mediaIds) {
        String cleanContent = content == null ? "" : content.trim();
        List<String> cleanMedia = mediaIds == null ? List.of() : mediaIds.stream().distinct().toList();
        if (cleanMedia.size() > 4) throw new ApiFailure(422, "TOO_MANY_IMAGES");
        if (cleanContent.isEmpty() && cleanMedia.isEmpty()) throw new ApiFailure(422, "EMPTY_POST");
        if (cleanContent.codePointCount(0, cleanContent.length()) > MAX_CONTENT_LENGTH) {
            throw new ApiFailure(422, "POST_TOO_LONG");
        }

        String postId = UUID.randomUUID().toString();
        db.insertManualPost(postId, authorId, cleanContent.isEmpty() ? null : cleanContent);
        int pos = 0;
        for (String mid : cleanMedia) {
            uuid(mid, "INVALID_MEDIA_ID");
            int updated = db.attachMedia(mid, postId, authorId, pos++);
            if (updated == 0) throw new ApiFailure(422, "INVALID_MEDIA_ID");
        }
        db.markRead(authorId);
        var page = list(authorId, 1, null);
        var created = page.items().stream().filter(p -> p.id().equals(postId)).findFirst()
                .orElseThrow(() -> new ApiFailure(500, "POST_LOAD_FAILED"));
        String actor = actorName(authorId);
        String body = !cleanContent.isEmpty()
                ? truncate(cleanContent, 50)
                : ("分享了 " + cleanMedia.size() + " 张照片");
        push.notifyOtherUsers(authorId, actor + " 发了一条新动态", body, "feed", "feed-post-" + postId);
        return created;
    }

    @Transactional
    public void deletePost(String userId, String postId) {
        uuid(postId, "POST_NOT_FOUND");
        var row = db.findActivePost(postId);
        if (row == null) throw new ApiFailure(404, "POST_NOT_FOUND");
        if (!row.authorId().equals(userId)) throw new ApiFailure(403, "FORBIDDEN");
        db.softDeletePost(postId, userId);
    }

    @Transactional
    public CommentView addComment(String authorId, String postId, String content) {
        uuid(postId, "POST_NOT_FOUND");
        if (db.findActivePost(postId) == null) throw new ApiFailure(404, "POST_NOT_FOUND");
        String clean = content == null ? "" : content.trim();
        if (clean.isEmpty() || clean.codePointCount(0, clean.length()) > MAX_COMMENT_LENGTH) {
            throw new ApiFailure(422, "INVALID_COMMENT");
        }
        String commentId = UUID.randomUUID().toString();
        db.insertComment(commentId, postId, authorId, clean);
        db.markRead(authorId);
        String actor = actorName(authorId);
        push.notifyOtherUsers(authorId, actor + " 评论了动态", truncate(clean, 50), "feed", "feed-comment-" + commentId);
        return db.listCommentsForPosts(List.of(postId)).stream()
                .filter(c -> c.id().equals(commentId))
                .map(c -> new CommentView(
                        c.id(),
                        new AuthorView(c.authorId(), c.authorUsername(), c.authorDisplayName(), c.authorAvatar()),
                        c.content(),
                        c.createdAt()
                ))
                .findFirst()
                .orElseThrow();
    }

    @Transactional
    public void deleteComment(String userId, String commentId) {
        uuid(commentId, "COMMENT_NOT_FOUND");
        int deleted = db.deleteComment(commentId, userId);
        if (deleted == 0) throw new ApiFailure(404, "COMMENT_NOT_FOUND");
    }

    @Transactional
    public List<ReactionSummary> toggleReaction(String userId, String postId, String emoji) {
        uuid(postId, "POST_NOT_FOUND");
        if (db.findActivePost(postId) == null) throw new ApiFailure(404, "POST_NOT_FOUND");
        if (emoji == null || !ALLOWED_EMOJIS.contains(emoji)) throw new ApiFailure(422, "INVALID_EMOJI");
        int removed = db.deleteReaction(postId, userId, emoji);
        if (removed == 0) {
            db.insertReaction(postId, userId, emoji);
            String actor = actorName(userId);
            push.notifyOtherUsers(userId, actor + " 给你点了 " + emoji, "快去动态看看吧", "feed", "feed-react-" + postId);
        }
        Map<String, List<String>> byEmoji = new LinkedHashMap<>();
        for (var r : db.listReactionsForPosts(List.of(postId))) {
            byEmoji.computeIfAbsent(r.emoji(), k -> new ArrayList<>()).add(r.userId());
        }
        List<ReactionSummary> res = new ArrayList<>();
        for (var entry : byEmoji.entrySet()) {
            res.add(new ReactionSummary(entry.getKey(), entry.getValue().size(), entry.getValue().contains(userId)));
        }
        return res;
    }

    public CoupleHeaderView coupleHeader(String dateStr) {
        LocalDate day = parseLocalDate(dateStr);
        LocalDate weekStart = day.with(DayOfWeek.MONDAY);
        LocalDate weekEnd = weekStart.plusDays(6);
        List<CoupleMemberView> members = db.listCoupleMembers(day.toString()).stream()
                .map(m -> new CoupleMemberView(
                        m.id(),
                        m.username(),
                        m.displayName(),
                        m.avatar(),
                        m.moodEmoji(),
                        m.moodText(),
                        m.moodUpdatedAt(),
                        m.trainedToday()
                ))
                .toList();
        var weekly = db.weeklySummary(weekStart.toString(), weekEnd.toString());
        return new CoupleHeaderView(day.toString(), members, weekly);
    }

    @Transactional
    public void updateMood(String userId, String dateStr, String emoji, String text) {
        LocalDate day = parseLocalDate(dateStr);
        if (emoji == null || !ALLOWED_MOODS.contains(emoji)) throw new ApiFailure(422, "INVALID_MOOD");
        String cleanText = text == null ? null : text.trim();
        if (cleanText != null && cleanText.isEmpty()) cleanText = null;
        if (cleanText != null && cleanText.codePointCount(0, cleanText.length()) > 30) {
            throw new ApiFailure(422, "MOOD_TEXT_TOO_LONG");
        }
        db.upsertMood(day.toString(), userId, emoji, cleanText);
    }

    public WorkoutDetailView getWorkoutDetail(String postId) {
        uuid(postId, "POST_NOT_FOUND");
        var ref = db.findWorkoutPostRef(postId);
        if (ref == null) throw new ApiFailure(404, "POST_NOT_FOUND");
        var meta = db.findSessionMeta(ref.authorId(), ref.sessionId());
        if (meta == null) throw new ApiFailure(404, "SESSION_NOT_FOUND");

        var exRows = db.listSessionExercises(ref.authorId(), ref.sessionId());
        var setRows = db.listSessionSets(ref.authorId(), ref.sessionId());
        Map<String, List<WorkoutSetDetailView>> setsByEx = new HashMap<>();
        double volumeKg = 0;
        int workingSets = 0;
        for (var s : setRows) {
            setsByEx.computeIfAbsent(s.sessionExerciseId(), k -> new ArrayList<>())
                    .add(new WorkoutSetDetailView(s.weightKg(), s.reps(), s.completed(), s.warmup(), s.rpe()));
            if (s.completed() && !s.warmup()) {
                workingSets++;
                if (s.weightKg() != null && s.reps() != null && s.weightKg() > 0 && s.reps() > 0) {
                    volumeKg += s.weightKg() * s.reps();
                }
            }
        }
        List<WorkoutExerciseDetailView> exercises = exRows.stream()
                .map(ex -> new WorkoutExerciseDetailView(ex.exerciseName(), setsByEx.getOrDefault(ex.id(), List.of())))
                .toList();
        String title = meta.templateName();
        if (title == null || title.isBlank()) {
            title = "AEROBIC".equals(meta.type()) ? "有氧训练" : "自由训练";
        }
        return new WorkoutDetailView(
                ref.id(),
                new AuthorView(ref.authorId(), ref.authorUsername(), ref.authorDisplayName(), ref.authorAvatar()),
                title,
                meta.type(),
                meta.localDate(),
                meta.durationSeconds(),
                meta.distanceKm(),
                Math.round(volumeKg * 10.0) / 10.0,
                workingSets,
                meta.notes(),
                exercises
        );
    }

    public int unreadCount(String userId) {
        return db.unreadCount(userId);
    }

    @Transactional
    public void markRead(String userId) {
        db.markRead(userId);
    }

    private String actorName(String userId) {
        String name = db.findUserDisplayName(userId);
        return (name == null || name.isBlank()) ? "TA" : name;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "…";
    }

    private static LocalDate parseLocalDate(String value) {
        if (value == null || value.isBlank()) return LocalDate.now(ZoneId.of("Asia/Shanghai"));
        try {
            return LocalDate.parse(value.trim());
        } catch (Exception ex) {
            throw new ApiFailure(422, "INVALID_DATE");
        }
    }

    private static int intOrZero(JsonNode node) {
        return node.isIntegralNumber() ? node.asInt() : 0;
    }

    private static String nullableText(JsonNode node, String field) {
        var n = node.path(field);
        return n.isMissingNode() || n.isNull() ? null : n.asString();
    }

    private static String uuid(String value, String errorCode) {
        try {
            if (value == null || !UUID.fromString(value).toString().equalsIgnoreCase(value)) {
                throw new IllegalArgumentException();
            }
            return value;
        } catch (IllegalArgumentException ex) {
            throw new ApiFailure(422, errorCode);
        }
    }
}
