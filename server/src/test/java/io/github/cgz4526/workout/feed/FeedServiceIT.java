package io.github.cgz4526.workout.feed;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import io.github.cgz4526.workout.identity.IdentityService;
import io.github.cgz4526.workout.shared.ApiFailure;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {
        "workout.registration-enabled=true",
        "workout.max-users=100",
        "workout.jobs.enabled=false"
    }
)
class FeedServiceIT {

    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
        DockerImageName.parse("postgres@sha256:ef257d85f76e48da1c64832459b59fcaba1a4dac97bf5d7450c77753542eee94")
            .asCompatibleSubstituteFor("postgres"))
        .withDatabaseName("workout_feed_test")
        .withUsername("workout_test")
        .withPassword(UUID.randomUUID().toString());

    static {
        POSTGRES.start();
    }

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @Autowired FeedService feed;
    @Autowired IdentityService identity;
    final JsonMapper json = JsonMapper.builder().build();

    @Test
    void coupleFeedLifecycleWorksEndToEnd() {
        var alice = identity.register("alice_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12), "test-pass-123");
        var bob = identity.register("bob_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12), "test-pass-123");

        String sessionId = UUID.randomUUID().toString();
        var sessionNode = json.valueToTree(Map.of(
            "type", "STRENGTH",
            "templateName", "胸训日",
            "durationSeconds", 3600,
            "localDate", "2026-12-12",
            "exercises", List.of(Map.of(
                "sets", List.of(
                    Map.of("weightKg", 60, "reps", 10, "completed", true, "warmup", false),
                    Map.of("weightKg", 40, "reps", 10, "completed", true, "warmup", true)
                )
            ))
        ));

        feed.publishWorkoutCard(alice.id(), sessionId, sessionNode);
        feed.publishWorkoutCard(alice.id(), sessionId, sessionNode); // idempotent on same session_id

        String mediaId = feed.uploadMedia(alice.id(), "image/jpeg", new byte[]{1, 2, 3, 4});
        var manual = feed.createPost(alice.id(), "今天练得超棒！", List.of(mediaId));
        assertThat(manual.mediaIds()).containsExactly(mediaId);
        assertThat(feed.getMedia(mediaId).data()).containsExactly(1, 2, 3, 4);

        assertThat(feed.unreadCount(bob.id())).isGreaterThanOrEqualTo(2);
        var list = feed.list(bob.id(), 20, null);
        assertThat(list.items()).hasSizeGreaterThanOrEqualTo(2);

        var workoutPost = list.items().stream().filter(p -> sessionId.equals(p.sessionId())).findFirst().orElseThrow();
        assertThat(workoutPost.workout().volumeKg()).isEqualTo(600.0);
        assertThat(workoutPost.workout().workingSets()).isEqualTo(1);

        var comment = feed.addComment(bob.id(), manual.id(), "太厉害啦 💪");
        assertThat(comment.content()).isEqualTo("太厉害啦 💪");
        assertThat(feed.unreadCount(alice.id())).isGreaterThanOrEqualTo(1);

        var reactions = feed.toggleReaction(bob.id(), manual.id(), "❤️");
        assertThat(reactions).anyMatch(r -> "❤️".equals(r.emoji()) && r.count() == 1 && r.reacted());

        feed.markRead(bob.id());
        assertThat(feed.unreadCount(bob.id())).isEqualTo(0);

        feed.updateMood(bob.id(), "2026-12-12", "🔥", "准备去练背");
        var header = feed.coupleHeader("2026-12-12");
        assertThat(header.members()).anyMatch(m -> bob.id().equals(m.id()) && "🔥".equals(m.moodEmoji()));

        assertThatThrownBy(() -> feed.deletePost(bob.id(), manual.id())).isInstanceOf(ApiFailure.class);
        feed.deletePost(alice.id(), manual.id());
        assertThat(feed.list(bob.id(), 20, null).items()).noneMatch(p -> manual.id().equals(p.id()));
    }
}
