package io.github.cgz4526.workout.feed;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import io.github.cgz4526.workout.identity.IdentityService;
import io.github.cgz4526.workout.shared.ApiFailure;

@RestController
@RequestMapping("/api/v1/feed")
public class FeedController {

    private final FeedService service;
    private final IdentityService identity;

    public FeedController(FeedService service, IdentityService identity) {
        this.service = service;
        this.identity = identity;
    }

    public record CreatePostRequest(String content, List<String> mediaIds) {}

    public record CreateCommentRequest(String content) {}

    public record ToggleReactionRequest(String emoji) {}

    public record UpdateMoodRequest(String localDate, String emoji, String text) {}

    @GetMapping("/posts")
    public FeedService.FeedPage listPosts(
            Authentication auth,
            @RequestParam(defaultValue = "20") int limit,
            @RequestParam(required = false) String cursor
    ) {
        String userId = identity.current(auth).id();
        return service.list(userId, limit, cursor);
    }

    @PostMapping("/posts")
    @ResponseStatus(HttpStatus.CREATED)
    public FeedService.PostView createPost(Authentication auth, @RequestBody CreatePostRequest request) {
        if (request == null) throw new ApiFailure(422, "INVALID_INPUT");
        String userId = identity.current(auth).id();
        return service.createPost(userId, request.content(), request.mediaIds());
    }

    @DeleteMapping("/posts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deletePost(Authentication auth, @PathVariable String id) {
        String userId = identity.current(auth).id();
        service.deletePost(userId, id);
    }

    @GetMapping("/posts/{id}/workout-detail")
    public FeedService.WorkoutDetailView getWorkoutDetail(Authentication auth, @PathVariable String id) {
        identity.current(auth);
        return service.getWorkoutDetail(id);
    }

    @PostMapping(value = "/media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, String> uploadMedia(Authentication auth, @RequestParam("file") MultipartFile file) throws IOException {
        String userId = identity.current(auth).id();
        if (file == null || file.isEmpty()) throw new ApiFailure(422, "EMPTY_FILE");
        String id = service.uploadMedia(userId, file.getContentType(), file.getBytes());
        return Map.of("id", id);
    }

    @GetMapping("/media/{id}")
    public ResponseEntity<byte[]> getMedia(Authentication auth, @PathVariable String id) {
        identity.current(auth);
        var row = service.getMedia(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(row.contentType()))
                .cacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePrivate())
                .body(row.data());
    }

    @PostMapping("/posts/{id}/comments")
    @ResponseStatus(HttpStatus.CREATED)
    public FeedService.CommentView addComment(
            Authentication auth,
            @PathVariable String id,
            @RequestBody CreateCommentRequest request
    ) {
        if (request == null) throw new ApiFailure(422, "INVALID_INPUT");
        String userId = identity.current(auth).id();
        return service.addComment(userId, id, request.content());
    }

    @DeleteMapping("/comments/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteComment(Authentication auth, @PathVariable String id) {
        String userId = identity.current(auth).id();
        service.deleteComment(userId, id);
    }

    @PostMapping("/posts/{id}/reactions")
    public List<FeedService.ReactionSummary> toggleReaction(
            Authentication auth,
            @PathVariable String id,
            @RequestBody ToggleReactionRequest request
    ) {
        if (request == null) throw new ApiFailure(422, "INVALID_INPUT");
        String userId = identity.current(auth).id();
        return service.toggleReaction(userId, id, request.emoji());
    }

    @GetMapping("/couple-header")
    public FeedService.CoupleHeaderView coupleHeader(
            Authentication auth,
            @RequestParam(required = false) String localDate
    ) {
        identity.current(auth);
        return service.coupleHeader(localDate);
    }

    @PutMapping("/mood")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateMood(Authentication auth, @RequestBody UpdateMoodRequest request) {
        if (request == null) throw new ApiFailure(422, "INVALID_INPUT");
        String userId = identity.current(auth).id();
        service.updateMood(userId, request.localDate(), request.emoji(), request.text());
    }

    @GetMapping("/unread")
    public Map<String, Integer> unread(Authentication auth) {
        String userId = identity.current(auth).id();
        return Map.of("count", service.unreadCount(userId));
    }

    @PostMapping("/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markRead(Authentication auth) {
        String userId = identity.current(auth).id();
        service.markRead(userId);
    }
}
