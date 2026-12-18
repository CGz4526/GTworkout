package io.github.cgz4526.workout.workouts;

import java.io.IOException;
import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import io.github.cgz4526.workout.identity.IdentityService;
import io.github.cgz4526.workout.shared.ApiFailure;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/v1")
public class WorkoutController {
    private final WorkoutService service;
    private final LibraryCleanupService cleanup;
    private final IdentityService identity;
    private final WorkoutImportService imports;
    private final AccountResourceService resources;
    private final tools.jackson.databind.json.JsonMapper json;
    public WorkoutController(WorkoutService service,IdentityService identity,WorkoutImportService imports,AccountResourceService resources,tools.jackson.databind.json.JsonMapper json,LibraryCleanupService cleanup) { this.service=service; this.identity=identity; this.imports=imports;this.resources=resources;this.json=json;this.cleanup=cleanup; }
    public record ArchiveRequest(long expectedVersion) {}
    public record ReopenRequest(long expectedVersion, String deviceId, String startedAt) {}
    public record CleanupRequest(String fingerprint) {}
    @PostMapping("/workout-sessions/{id}/reopen")
    public WorkoutService.View reopenSession(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable UUID id,@RequestBody ReopenRequest input){
      if(input==null)throw new ApiFailure(422,"INVALID_REOPEN_INPUT");
      return service.reopen(user(auth,expected),id.toString(),input.deviceId(),input.expectedVersion(),input.startedAt());
    }
    @PostMapping("/workout-sessions/{id}/archive")
    public WorkoutService.View archiveSession(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable UUID id,@RequestBody ArchiveRequest input){return cleanup.archiveSession(user(auth,expected),id.toString(),input.expectedVersion());}
    @PostMapping("/exercises/{id}/archive")
    public WorkoutMapper.ExerciseRow archiveExercise(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable UUID id,@RequestBody ArchiveRequest input){return cleanup.archiveExercise(user(auth,expected),id.toString(),input.expectedVersion());}
    @GetMapping("/exercise-cleanup")
    public LibraryCleanupService.Preview cleanupPreview(Authentication auth,@RequestHeader("X-Expected-User") String expected){return cleanup.preview(user(auth,expected));}
    @PostMapping("/exercise-cleanup")
    public LibraryCleanupService.Preview cleanupApply(Authentication auth,@RequestHeader("X-Expected-User") String expected,@RequestBody CleanupRequest input){return cleanup.apply(user(auth,expected),input.fingerprint());}
    @PutMapping("/exercises/{id}")
    public JsonNode editExercise(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable String id,HttpServletRequest request) throws IOException {
      String account=user(auth,expected);byte[] bytes=request.getInputStream().readNBytes(4097);
      if(bytes.length>4096)throw new ApiFailure(413,"RESOURCE_TOO_LARGE");
      JsonNode body;try{body=json.readTree(bytes);}catch(Exception ex){throw new ApiFailure(422,"INVALID_EXERCISE_INPUT");}
      if(body==null||!body.isObject())throw new ApiFailure(422,"INVALID_EXERCISE_INPUT");
      return resources.editExercise(account,id,body);
    }
    private String user(Authentication auth,String expected) {
        service.requireEnabled(); String id=identity.current(auth).id();
        if(expected==null||!id.equals(expected)) throw new ApiFailure(409,"ACCOUNT_CHANGED");
        return id;
    }
    @PostMapping(value="/workout-sessions",consumes=MediaType.APPLICATION_JSON_VALUE)
    public JsonNode create(Authentication auth,@RequestHeader("X-Expected-User") String expected,HttpServletRequest request) throws IOException {
        return save(auth,expected,null,request);
    }
    @PutMapping(value="/workout-sessions/{id}",consumes=MediaType.APPLICATION_JSON_VALUE)
    public JsonNode update(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable UUID id,HttpServletRequest request) throws IOException {
        return save(auth,expected,id,request);
    }
    private JsonNode save(Authentication auth,String expected,UUID id,HttpServletRequest request) throws IOException {
        String user=user(auth,expected);
        WorkoutInput.Validated input;
        try { input=WorkoutInput.read(request.getInputStream(),id); }
        catch(IllegalArgumentException ex) { throw new ApiFailure(ex.getMessage().equals("WORKOUT_TOO_LARGE")?413:422,"INVALID_WORKOUT_INPUT"); }
        return service.save(user,input);
    }
    @GetMapping("/workout-sessions/{id}")
    public WorkoutService.View get(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable String id) { return service.get(user(auth,expected),id); }
    @PostMapping(value="/workout-sessions/{id}/revisions",consumes=MediaType.APPLICATION_JSON_VALUE)
    public JsonNode revise(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable UUID id,HttpServletRequest request) throws IOException {
        String account=user(auth,expected); WorkoutInput.Validated input;
        try { input=WorkoutInput.read(request.getInputStream(),id); }
        catch(IllegalArgumentException ex) { throw new ApiFailure(ex.getMessage().equals("WORKOUT_TOO_LARGE")?413:422,"INVALID_WORKOUT_INPUT"); }
        return service.revise(account,input);
    }
    @GetMapping("/workout-sessions")
    public WorkoutService.Page list(Authentication auth,@RequestHeader("X-Expected-User") String expected,@RequestParam(defaultValue="20") int limit,@RequestParam(required=false) String cursor) { return service.list(user(auth,expected),limit,cursor); }
    @PostMapping(value="/exercises",consumes=MediaType.APPLICATION_JSON_VALUE)
    public JsonNode exercise(Authentication auth,@RequestHeader("X-Expected-User") String expected,HttpServletRequest request) throws IOException {
        String user=user(auth,expected); WorkoutInput.ExerciseInput input;
        try { input=WorkoutInput.readExercise(request.getInputStream()); }
        catch(IllegalArgumentException ex) { throw new ApiFailure(ex.getMessage().equals("WORKOUT_TOO_LARGE")?413:422,"INVALID_EXERCISE_INPUT"); }
        return service.createExercise(user,input);
    }
    @GetMapping("/exercises")
    public WorkoutService.ExercisePage exercises(Authentication auth,@RequestHeader("X-Expected-User") String expected,@RequestParam(defaultValue="100") int limit,@RequestParam(required=false) String cursor) { return service.exercises(user(auth,expected),limit,cursor); }
    @GetMapping("/training-imports/{backupId}/preview")
    public WorkoutImportService.Preview preview(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable String backupId) { return imports.preview(user(auth,expected),backupId); }
    @PostMapping(value="/training-imports/{backupId}/commit",consumes=MediaType.APPLICATION_JSON_VALUE)
    public WorkoutImportService.Result commit(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable String backupId,HttpServletRequest request) throws IOException {
        String user=user(auth,expected); WorkoutInput.ImportConfirmation confirmation;
        try { confirmation=WorkoutInput.readImportConfirmation(request.getInputStream()); }
        catch(IllegalArgumentException ex) { throw new ApiFailure(ex.getMessage().equals("WORKOUT_TOO_LARGE")?413:422,"INVALID_IMPORT_CONFIRMATION"); }
        return imports.commit(user,backupId,confirmation.sha256(),confirmation.acceptPartial());
    }
}
