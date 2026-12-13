package io.github.cgz4526.workout.feed;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
public interface FeedMapper {

    record PostRow(
            String id,
            String authorId,
            String authorUsername,
            String authorDisplayName,
            String authorAvatar,
            String kind,
            String sessionId,
            String content,
            String workoutSnapshot,
            String createdAt
    ) {}

    record MediaMetaRow(String id, String postId, int position) {}

    record MediaDataRow(String id, String contentType, byte[] data) {}

    record CommentRow(
            String id,
            String postId,
            String authorId,
            String authorUsername,
            String authorDisplayName,
            String authorAvatar,
            String content,
            String createdAt
    ) {}

    record ReactionRow(String postId, String userId, String emoji) {}

    record ActivePostRow(String id, String authorId) {}

    record WorkoutPostRefRow(
            String id,
            String authorId,
            String authorUsername,
            String authorDisplayName,
            String authorAvatar,
            String sessionId
    ) {}

    record SessionMetaRow(
            String id,
            String type,
            String templateName,
            String localDate,
            int durationSeconds,
            Double distanceKm,
            String notes
    ) {}

    record SessionExerciseRow(String id, String exerciseName, int position) {}

    record SessionSetRow(
            String sessionExerciseId,
            int position,
            Double weightKg,
            Integer reps,
            boolean completed,
            boolean warmup,
            Double rpe
    ) {}

    record CoupleMemberRow(
            String id,
            String username,
            String displayName,
            String avatar,
            String moodEmoji,
            String moodText,
            String moodUpdatedAt,
            boolean trainedToday
    ) {}

    record WeeklySummaryRow(int sessions, int durationSeconds, double volumeKg) {}

    @Insert("""
        INSERT INTO feed_post (id, author_id, kind, session_id, content, workout_snapshot)
        VALUES (CAST(#{id} AS uuid), CAST(#{authorId} AS uuid), 'WORKOUT', CAST(#{sessionId} AS uuid), NULL, CAST(#{snapshot} AS jsonb))
        ON CONFLICT (session_id) DO NOTHING
        """)
    int insertWorkoutPost(
            @Param("id") String id,
            @Param("authorId") String authorId,
            @Param("sessionId") String sessionId,
            @Param("snapshot") String snapshot
    );

    @Select("SELECT COALESCE(NULLIF(TRIM(display_name), ''), normalized_username) FROM app_user WHERE id = CAST(#{id} AS uuid)")
    String findUserDisplayName(@Param("id") String id);

    @Insert("""
        INSERT INTO feed_post (id, author_id, kind, session_id, content, workout_snapshot)
        VALUES (CAST(#{id} AS uuid), CAST(#{authorId} AS uuid), 'MANUAL', NULL, #{content}, NULL)
        """)
    void insertManualPost(
            @Param("id") String id,
            @Param("authorId") String authorId,
            @Param("content") String content
    );

    @Select("""
        <script>
        SELECT
            p.id::text AS id,
            p.author_id::text AS authorId,
            u.normalized_username AS authorUsername,
            u.display_name AS authorDisplayName,
            u.avatar AS authorAvatar,
            p.kind AS kind,
            p.session_id::text AS sessionId,
            p.content AS content,
            p.workout_snapshot::text AS workoutSnapshot,
            p.created_at::text AS createdAt
        FROM feed_post p
        JOIN app_user u ON u.id = p.author_id
        WHERE NOT p.deleted
        <if test="before != null">
          AND (p.created_at, p.id) &lt; (#{before}, CAST(#{beforeId} AS uuid))
        </if>
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT #{limit}
        </script>
        """)
    List<PostRow> listPosts(
            @Param("before") OffsetDateTime before,
            @Param("beforeId") String beforeId,
            @Param("limit") int limit
    );

    @Select("SELECT id::text AS id, author_id::text AS authorId FROM feed_post WHERE id = CAST(#{id} AS uuid) AND NOT deleted")
    ActivePostRow findActivePost(@Param("id") String id);

    @Select("""
        SELECT
            p.id::text AS id,
            p.author_id::text AS authorId,
            u.normalized_username AS authorUsername,
            u.display_name AS authorDisplayName,
            u.avatar AS authorAvatar,
            p.session_id::text AS sessionId
        FROM feed_post p
        JOIN app_user u ON u.id = p.author_id
        WHERE p.id = CAST(#{id} AS uuid)
          AND NOT p.deleted
          AND p.kind = 'WORKOUT'
          AND p.session_id IS NOT NULL
        """)
    WorkoutPostRefRow findWorkoutPostRef(@Param("id") String id);

    @Select("""
        SELECT
            id::text AS id,
            type AS type,
            template_name AS templateName,
            local_date::text AS localDate,
            duration_seconds AS durationSeconds,
            distance_km::double precision AS distanceKm,
            notes AS notes
        FROM live_session
        WHERE user_id = CAST(#{userId} AS uuid)
          AND id = CAST(#{sessionId} AS uuid)
          AND NOT archived
        """)
    SessionMetaRow findSessionMeta(@Param("userId") String userId, @Param("sessionId") String sessionId);

    @Select("""
        SELECT id::text AS id, exercise_name AS exerciseName, position
        FROM live_session_exercise
        WHERE user_id = CAST(#{userId} AS uuid)
          AND session_id = CAST(#{sessionId} AS uuid)
        ORDER BY position ASC
        """)
    List<SessionExerciseRow> listSessionExercises(@Param("userId") String userId, @Param("sessionId") String sessionId);

    @Select("""
        SELECT
            session_exercise_id::text AS sessionExerciseId,
            position,
            weight_kg::double precision AS weightKg,
            reps,
            completed,
            warmup,
            rpe::double precision AS rpe
        FROM live_set
        WHERE user_id = CAST(#{userId} AS uuid)
          AND session_id = CAST(#{sessionId} AS uuid)
        ORDER BY position ASC
        """)
    List<SessionSetRow> listSessionSets(@Param("userId") String userId, @Param("sessionId") String sessionId);

    @Update("UPDATE feed_post SET deleted = true WHERE id = CAST(#{id} AS uuid) AND author_id = CAST(#{authorId} AS uuid) AND NOT deleted")
    int softDeletePost(@Param("id") String id, @Param("authorId") String authorId);

    @Insert("""
        INSERT INTO feed_media (id, post_id, uploader_id, content_type, data, position)
        VALUES (CAST(#{id} AS uuid), NULL, CAST(#{uploaderId} AS uuid), #{contentType}, #{data}, 0)
        """)
    void insertMedia(
            @Param("id") String id,
            @Param("uploaderId") String uploaderId,
            @Param("contentType") String contentType,
            @Param("data") byte[] data
    );

    @Update("""
        UPDATE feed_media
        SET post_id = CAST(#{postId} AS uuid), position = #{position}
        WHERE id = CAST(#{mediaId} AS uuid) AND uploader_id = CAST(#{uploaderId} AS uuid) AND post_id IS NULL
        """)
    int attachMedia(
            @Param("mediaId") String mediaId,
            @Param("postId") String postId,
            @Param("uploaderId") String uploaderId,
            @Param("position") int position
    );

    @Select("SELECT id::text, content_type AS contentType, data FROM feed_media WHERE id = CAST(#{id} AS uuid)")
    MediaDataRow findMedia(@Param("id") String id);

    @Select("""
        <script>
        SELECT id::text AS id, post_id::text AS postId, position
        FROM feed_media
        WHERE post_id IN <foreach collection="postIds" item="pid" open="(" separator="," close=")">CAST(#{pid} AS uuid)</foreach>
        ORDER BY position ASC
        </script>
        """)
    List<MediaMetaRow> listMediaForPosts(@Param("postIds") List<String> postIds);

    @Select("""
        <script>
        SELECT
            c.id::text AS id,
            c.post_id::text AS postId,
            c.author_id::text AS authorId,
            u.normalized_username AS authorUsername,
            u.display_name AS authorDisplayName,
            u.avatar AS authorAvatar,
            c.content AS content,
            c.created_at::text AS createdAt
        FROM feed_comment c
        JOIN app_user u ON u.id = c.author_id
        WHERE c.post_id IN <foreach collection="postIds" item="pid" open="(" separator="," close=")">CAST(#{pid} AS uuid)</foreach>
        ORDER BY c.created_at ASC
        </script>
        """)
    List<CommentRow> listCommentsForPosts(@Param("postIds") List<String> postIds);

    @Insert("""
        INSERT INTO feed_comment (id, post_id, author_id, content)
        VALUES (CAST(#{id} AS uuid), CAST(#{postId} AS uuid), CAST(#{authorId} AS uuid), #{content})
        """)
    void insertComment(
            @Param("id") String id,
            @Param("postId") String postId,
            @Param("authorId") String authorId,
            @Param("content") String content
    );

    @Delete("DELETE FROM feed_comment WHERE id = CAST(#{id} AS uuid) AND author_id = CAST(#{authorId} AS uuid)")
    int deleteComment(@Param("id") String id, @Param("authorId") String authorId);

    @Select("""
        <script>
        SELECT post_id::text AS postId, user_id::text AS userId, emoji
        FROM feed_reaction
        WHERE post_id IN <foreach collection="postIds" item="pid" open="(" separator="," close=")">CAST(#{pid} AS uuid)</foreach>
        ORDER BY created_at ASC
        </script>
        """)
    List<ReactionRow> listReactionsForPosts(@Param("postIds") List<String> postIds);

    @Delete("DELETE FROM feed_reaction WHERE post_id = CAST(#{postId} AS uuid) AND user_id = CAST(#{userId} AS uuid) AND emoji = #{emoji}")
    int deleteReaction(@Param("postId") String postId, @Param("userId") String userId, @Param("emoji") String emoji);

    @Insert("""
        INSERT INTO feed_reaction (post_id, user_id, emoji)
        VALUES (CAST(#{postId} AS uuid), CAST(#{userId} AS uuid), #{emoji})
        ON CONFLICT DO NOTHING
        """)
    void insertReaction(@Param("postId") String postId, @Param("userId") String userId, @Param("emoji") String emoji);

    @Select("""
        SELECT
            u.id::text AS id,
            u.normalized_username AS username,
            u.display_name AS displayName,
            u.avatar AS avatar,
            m.mood_emoji AS moodEmoji,
            m.mood_text AS moodText,
            m.updated_at::text AS moodUpdatedAt,
            EXISTS (
                SELECT 1
                FROM live_session ls
                WHERE ls.user_id = u.id
                  AND ls.status = 'COMPLETED'
                  AND NOT ls.archived
                  AND ls.type <> 'REST'
                  AND ls.local_date = CAST(#{localDate} AS date)
            ) AS trainedToday
        FROM app_user u
        LEFT JOIN couple_daily_mood m ON m.user_id = u.id AND m.local_date = CAST(#{localDate} AS date)
        WHERE u.status = 'ACTIVE'
        ORDER BY u.created_at ASC
        LIMIT 10
        """)
    List<CoupleMemberRow> listCoupleMembers(@Param("localDate") String localDate);

    @Insert("""
        INSERT INTO couple_daily_mood (local_date, user_id, mood_emoji, mood_text, updated_at)
        VALUES (CAST(#{localDate} AS date), CAST(#{userId} AS uuid), #{emoji}, #{text}, now())
        ON CONFLICT (local_date, user_id)
        DO UPDATE SET mood_emoji = excluded.mood_emoji, mood_text = excluded.mood_text, updated_at = now()
        """)
    void upsertMood(
            @Param("localDate") String localDate,
            @Param("userId") String userId,
            @Param("emoji") String emoji,
            @Param("text") String text
    );

    @Select("""
        SELECT
            COUNT(*)::int AS sessions,
            COALESCE(SUM(s.duration_seconds), 0)::int AS durationSeconds,
            COALESCE((
                SELECT SUM(COALESCE(st.weight_kg, 0) * COALESCE(st.reps, 0))
                FROM live_set st
                JOIN live_session ls ON ls.id = st.session_id AND ls.user_id = st.user_id
                WHERE ls.status = 'COMPLETED'
                  AND NOT ls.archived
                  AND ls.type = 'STRENGTH'
                  AND ls.local_date >= CAST(#{weekStart} AS date)
                  AND ls.local_date <= CAST(#{weekEnd} AS date)
                  AND st.completed
                  AND NOT st.warmup
            ), 0)::double precision AS volumeKg
        FROM live_session s
        WHERE s.status = 'COMPLETED'
          AND NOT s.archived
          AND s.type <> 'REST'
          AND s.local_date >= CAST(#{weekStart} AS date)
          AND s.local_date <= CAST(#{weekEnd} AS date)
        """)
    WeeklySummaryRow weeklySummary(@Param("weekStart") String weekStart, @Param("weekEnd") String weekEnd);

    @Insert("""
        INSERT INTO feed_read_state (user_id, last_seen_at)
        VALUES (CAST(#{userId} AS uuid), now())
        ON CONFLICT (user_id) DO UPDATE SET last_seen_at = now()
        """)
    void markRead(@Param("userId") String userId);

    @Select("""
        SELECT (
            (SELECT COUNT(*) FROM feed_post p
             LEFT JOIN feed_read_state r ON r.user_id = CAST(#{userId} AS uuid)
             WHERE NOT p.deleted
               AND p.author_id <> CAST(#{userId} AS uuid)
               AND p.created_at > COALESCE(r.last_seen_at, to_timestamp(0)))
            +
            (SELECT COUNT(*) FROM feed_comment c
             JOIN feed_post p ON p.id = c.post_id
             LEFT JOIN feed_read_state r ON r.user_id = CAST(#{userId} AS uuid)
             WHERE NOT p.deleted
               AND c.author_id <> CAST(#{userId} AS uuid)
               AND c.created_at > COALESCE(r.last_seen_at, to_timestamp(0)))
        )::int
        """)
    int unreadCount(@Param("userId") String userId);
}
