package io.github.cgz4526.workout.workouts;

import java.io.IOException;
import java.util.List;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import io.github.cgz4526.workout.identity.IdentityService;
import io.github.cgz4526.workout.shared.ApiFailure;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequestMapping("/api/v1/account-resources")
public class AccountResourceController {
  private final AccountResourceService resources;
  private final IdentityService identity;
  private final JsonMapper json;
  public AccountResourceController(AccountResourceService resources,IdentityService identity,JsonMapper json){this.resources=resources;this.identity=identity;this.json=json;}
  private String user(Authentication auth,String expected){String user=identity.current(auth).id();if(!user.equals(expected))throw new ApiFailure(409,"ACCOUNT_CHANGED");return user;}
  @GetMapping("/{kind}") public List<AccountResourceService.View> list(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable String kind){return resources.list(user(auth,expected),kind);}
  @PutMapping("/{kind}/{key}") public AccountResourceService.View save(Authentication auth,@RequestHeader("X-Expected-User") String expected,@PathVariable String kind,@PathVariable String key,HttpServletRequest request) throws IOException {
    String account=user(auth,expected);byte[] bytes=request.getInputStream().readNBytes(262145);
    if(bytes.length>262144)throw new ApiFailure(413,"RESOURCE_TOO_LARGE");
    tools.jackson.databind.JsonNode body;
    try{body=json.readTree(bytes);}catch(Exception ex){throw new ApiFailure(422,"INVALID_ACCOUNT_RESOURCE");}
    if(body==null)throw new ApiFailure(422,"INVALID_ACCOUNT_RESOURCE");
    return resources.save(account,kind,key,body);
  }
}
