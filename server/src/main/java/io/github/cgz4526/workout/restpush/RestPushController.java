package io.github.cgz4526.workout.restpush;

import java.io.IOException;
import java.util.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import io.github.cgz4526.workout.identity.IdentityService;
import io.github.cgz4526.workout.shared.ApiFailure;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequestMapping("/api/v1/rest-push")
public class RestPushController {
  private final RestPushService service; private final RestPushGateway gateway; private final IdentityService identity; private final JsonMapper json;
  public RestPushController(RestPushService service,RestPushGateway gateway,IdentityService identity,JsonMapper json){this.service=service;this.gateway=gateway;this.identity=identity;this.json=json;}
  @ExceptionHandler(org.springframework.dao.DuplicateKeyException.class)
  public org.springframework.http.ResponseEntity<Map<String,String>> duplicateSubscription(){return org.springframework.http.ResponseEntity.status(409).body(Map.of("code","PUSH_SUBSCRIPTION_OWNED"));}
  private String user(Authentication auth,String expected){String id=identity.current(auth).id();if(!id.equals(expected))throw new ApiFailure(409,"ACCOUNT_CHANGED");return id;}
  private JsonNode body(HttpServletRequest request)throws IOException{byte[] bytes=request.getInputStream().readNBytes(4097);if(bytes.length>4096)throw new ApiFailure(413,"PUSH_INPUT_TOO_LARGE");try{var n=json.readTree(bytes);if(n==null||!n.isObject())throw new IllegalArgumentException();return n;}catch(Exception ex){throw new ApiFailure(422,"INVALID_PUSH_INPUT");}}
  private String text(JsonNode n,String field){if(!n.path(field).isString()||n.path(field).asString().length()>2048)throw new ApiFailure(422,"INVALID_PUSH_INPUT");return n.path(field).asString();}
  @GetMapping("/config") public Map<String,Object> config(Authentication auth,@RequestHeader("X-Expected-User")String expected){user(auth,expected);return Map.of("enabled",gateway.enabled(),"publicKey",gateway.publicKey());}
  @GetMapping("/subscriptions/{device}") public RestPushService.SubscriptionView status(Authentication auth,@RequestHeader("X-Expected-User")String expected,@PathVariable UUID device){return service.status(user(auth,expected),device.toString());}
  @PostMapping("/subscriptions") public RestPushService.SubscriptionView subscribe(Authentication auth,@RequestHeader("X-Expected-User")String expected,HttpServletRequest request)throws IOException{
    String owner=user(auth,expected);var n=body(request);return service.subscribe(owner,text(n,"deviceId"),text(n,"endpoint"),text(n,"p256dh"),text(n,"auth"),request.getSession().getId());
  }
  @PostMapping("/subscriptions/{device}/disable") public Map<String,Boolean> disable(Authentication auth,@RequestHeader("X-Expected-User")String expected,@PathVariable UUID device){service.disable(user(auth,expected),device.toString());return Map.of("enabled",false);}
  @PostMapping("/subscriptions/{device}/test") public Map<String,Boolean> test(Authentication auth,@RequestHeader("X-Expected-User")String expected,@PathVariable UUID device){service.test(user(auth,expected),device.toString());return Map.of("accepted",true);}
  @GetMapping("/reminders/{session}/{device}") public RestPushService.ReminderView reminder(Authentication auth,@RequestHeader("X-Expected-User")String expected,@PathVariable UUID session,@PathVariable UUID device){return service.get(user(auth,expected),session.toString(),device.toString());}
  @PutMapping("/reminders/{session}/{device}") public RestPushService.ReminderView schedule(Authentication auth,@RequestHeader("X-Expected-User")String expected,@PathVariable UUID session,@PathVariable UUID device,HttpServletRequest request)throws IOException{
    String owner=user(auth,expected);var n=body(request);if(!n.path("expectedVersion").isIntegralNumber()||!n.path("expectedVersion").canConvertToLong()||(!n.path("endsAt").isNull()&&(!n.path("endsAt").isIntegralNumber()||!n.path("endsAt").canConvertToLong())))throw new ApiFailure(422,"INVALID_PUSH_INPUT");
    return service.schedule(owner,session.toString(),device.toString(),text(n,"mutationId"),n.path("expectedVersion").asLong(),n.path("endsAt").isNull()?null:n.path("endsAt").asLong(),request.getSession().getId());
  }
  @GetMapping("/delivery/{id}") public Map<String,Boolean> delivery(Authentication auth,@PathVariable UUID id,@RequestParam long version){return Map.of("valid",service.deliverable(identity.current(auth).id(),id.toString(),version));}
}
