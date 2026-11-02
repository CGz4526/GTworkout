package io.github.cgz4526.workout;

import java.util.*;
import java.io.ByteArrayInputStream;
import java.net.*;
import java.net.http.*;
import org.junit.jupiter.api.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.jdbc.core.JdbcTemplate;
import io.github.cgz4526.workout.identity.IdentityService;
import io.github.cgz4526.workout.workouts.*;
import io.github.cgz4526.workout.restpush.*;
import tools.jackson.databind.json.JsonMapper;

@TestPropertySource(properties={"workout.training-write-enabled=true","workout.rest-push.dispatch-enabled=false"})
class RestPushIT extends PostgresTestBase {
  @Autowired RestPushService push;@Autowired WorkoutService workouts;@Autowired IdentityService identity;@Autowired JdbcTemplate db;
  @MockitoBean RestPushGateway gateway;
  @Value("${local.server.port}") int port;
  final JsonMapper json=JsonMapper.builder().build();
  record Fixture(String user,String device,String session,String cookieSession,String endpoint) {}
  @BeforeEach void gateway(){when(gateway.enabled()).thenReturn(true);when(gateway.publicKey()).thenReturn("synthetic-public-key");when(gateway.send(anyString(),anyString(),anyString(),anyString(),anyString(),anyInt())).thenReturn(201);}
  String id(){return UUID.randomUUID().toString();}
  Fixture fixture() throws Exception {
    String user=identity.register("push_"+id().replace("-","").substring(0,14),"synthetic-push-password").id(),device=id(),session=id(),cookie=id();
    db.update("INSERT INTO spring_session(primary_id,session_id,creation_time,last_access_time,max_inactive_interval,expiry_time) VALUES (?,?,?,?,?,?)",id(),cookie,System.currentTimeMillis(),System.currentTimeMillis(),3600,System.currentTimeMillis()+3600000);
    var document=Map.of("id",session,"type","STRENGTH","status","ACTIVE","occurredAt","2026-10-31T10:00:00Z","localDate","2026-10-31","utcOffsetMinutes",480,"durationSeconds",0,"exercises",List.of());
    var body=json.writeValueAsBytes(Map.of("mutationId",id(),"deviceId",device,"expectedVersion",0,"session",document));
    workouts.save(user,WorkoutInput.read(new ByteArrayInputStream(body),null));
    return new Fixture(user,device,session,cookie,"https://web.push.apple.com/"+id());
  }
  void subscribe(Fixture f){byte[] pub=HexFormat.of().parseHex("046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5");push.subscribe(f.user,f.device,f.endpoint,Base64.getUrlEncoder().withoutPadding().encodeToString(pub),Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[16]),f.cookieSession);}
  RestPushService.ReminderView schedule(Fixture f,long version,Long end){return push.schedule(f.user,f.session,f.device,id(),version,end,f.cookieSession);}
  void due(Fixture f){db.update("UPDATE rest_push_reminder SET ends_at=now()-interval '1 second',request_end=? WHERE user_id=?::uuid",System.currentTimeMillis()-1000,f.user);}
  @Test void isolatesEndpointAndSessionOwnershipAndVersions()throws Exception{
    var a=fixture();var b=fixture();subscribe(a);
    assertThatThrownBy(()->push.subscribe(b.user,b.device,a.endpoint,Base64.getUrlEncoder().encodeToString(new byte[65]),"bad",b.cookieSession)).hasMessage("INVALID_PUSH_KEYS");
    byte[] pub=HexFormat.of().parseHex("046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5");
    assertThatThrownBy(()->push.subscribe(b.user,b.device,a.endpoint,Base64.getUrlEncoder().encodeToString(pub),Base64.getUrlEncoder().encodeToString(new byte[16]),b.cookieSession)).hasMessage("PUSH_SUBSCRIPTION_OWNED");
    subscribe(b);
    assertThatThrownBy(()->push.schedule(b.user,a.session,b.device,id(),0,System.currentTimeMillis()+30000,b.cookieSession)).hasMessage("SESSION_NOT_FOUND");
    String mutation=id();long end=System.currentTimeMillis()+60000;
    assertThat(push.schedule(a.user,a.session,a.device,mutation,0,end,a.cookieSession).version()).isEqualTo(1);
    assertThat(push.schedule(a.user,a.session,a.device,mutation,0,end,a.cookieSession).version()).isEqualTo(1);
    assertThatThrownBy(()->schedule(a,0,end+1000)).hasMessage("REST_VERSION_CONFLICT");
    assertThatThrownBy(()->push.schedule(a.user,a.session,a.device,mutation,0,end+1000,a.cookieSession)).hasMessage("IDEMPOTENCY_CONFLICT");
    assertThat(schedule(a,1,end+30000).version()).isEqualTo(2);
    assertThat(schedule(a,2,null).state()).isEqualTo("CANCELLED");
    push.dispatch();verify(gateway,never()).send(anyString(),anyString(),anyString(),anyString(),anyString(),anyInt());
  }
  @Test void dispatchesOnceWithShortGenericPayloadAndChecksBrowserValidation()throws Exception{
    var f=fixture();subscribe(f);schedule(f,0,System.currentTimeMillis()+30000);due(f);
    push.dispatch();push.dispatch();
    var payload=org.mockito.ArgumentCaptor.forClass(String.class);
    verify(gateway,times(1)).send(eq(f.endpoint),anyString(),anyString(),payload.capture(),anyString(),intThat(ttl->ttl<=30));
    var n=json.readTree(payload.getValue());assertThat(n.has("exerciseName")).isFalse();assertThat(n.path("sessionId").asString()).isEqualTo(f.session);
    String reminder=n.path("id").asString();assertThat(push.deliverable(f.user,reminder,1)).isTrue();
    schedule(f,1,null);assertThat(push.deliverable(f.user,reminder,1)).isFalse();
  }
  @Test void rejectsEndedTrainingExpiredSessionAndDisabledSubscription()throws Exception{
    for(String scenario:List.of("completed","logout","disabled","expired")){
      var f=fixture();subscribe(f);schedule(f,0,System.currentTimeMillis()+30000);due(f);
      if(scenario.equals("completed"))db.update("UPDATE live_session SET status='COMPLETED' WHERE id=?::uuid",f.session);
      if(scenario.equals("logout"))db.update("UPDATE spring_session SET expiry_time=0 WHERE session_id=?",f.cookieSession);
      if(scenario.equals("disabled"))push.disable(f.user,f.device);
      if(scenario.equals("expired"))db.update("UPDATE rest_push_reminder SET ends_at=now()-interval '60 seconds' WHERE user_id=?::uuid",f.user);
      push.dispatch();
    }
    verify(gateway,never()).send(anyString(),anyString(),anyString(),anyString(),anyString(),anyInt());
  }
  @Test void boundedRetryAndGoneEndpointsAndLeaseRecovery()throws Exception{
    var f=fixture();subscribe(f);schedule(f,0,System.currentTimeMillis()+30000);due(f);
    when(gateway.send(anyString(),anyString(),anyString(),anyString(),anyString(),anyInt())).thenReturn(503);
    for(int i=0;i<4;i++){db.update("UPDATE rest_push_reminder SET next_attempt_at=now()-interval '1 second' WHERE user_id=?::uuid",f.user);push.dispatch();}
    assertThat(push.get(f.user,f.session,f.device).state()).isEqualTo("FAILED");
    verify(gateway,times(3)).send(anyString(),anyString(),anyString(),anyString(),anyString(),anyInt());
    var second=fixture();subscribe(second);schedule(second,0,System.currentTimeMillis()+30000);due(second);
    db.update("UPDATE rest_push_reminder SET state='SENDING',lease_until=now()-interval '1 second' WHERE user_id=?::uuid",second.user);
    when(gateway.send(anyString(),anyString(),anyString(),anyString(),anyString(),anyInt())).thenReturn(410);
    push.dispatch();assertThat(push.status(second.user,second.device).enabled()).isFalse();
  }
  @Test void concurrentClaimDoesNotSendSameVersionTwice()throws Exception{
    var f=fixture();subscribe(f);schedule(f,0,System.currentTimeMillis()+30000);due(f);
    var pool=java.util.concurrent.Executors.newFixedThreadPool(2);
    try{var a=pool.submit(()->push.dispatch());var b=pool.submit(()->push.dispatch());a.get(10,java.util.concurrent.TimeUnit.SECONDS);b.get(10,java.util.concurrent.TimeUnit.SECONDS);}
    finally{pool.shutdownNow();}
    verify(gateway,times(1)).send(anyString(),anyString(),anyString(),anyString(),anyString(),anyInt());
  }
  @Test void httpConfigRequiresIdentityAndMutationsRequireCsrf()throws Exception{
    var f=fixture();String username=db.queryForObject("SELECT normalized_username FROM app_user WHERE id=?::uuid",String.class,f.user);
    var client=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
    String base="http://localhost:"+port+"/api/v1";
    java.util.function.Function<String,HttpRequest.Builder> req=p->HttpRequest.newBuilder(URI.create(base+p));
    var csrf=json.readTree(client.send(req.apply("/auth/csrf").GET().build(),HttpResponse.BodyHandlers.ofString()).body()).path("token").asString();
    assertThat(client.send(req.apply("/auth/login").header("Content-Type","application/x-www-form-urlencoded").header("X-CSRF-TOKEN",csrf).POST(HttpRequest.BodyPublishers.ofString("username="+username+"&password=synthetic-push-password")).build(),HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(200);
    assertThat(client.send(req.apply("/rest-push/config").header("X-Expected-User",f.user).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(200);
    assertThat(client.send(req.apply("/rest-push/config").header("X-Expected-User",id()).GET().build(),HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(409);
    assertThat(client.send(req.apply("/rest-push/subscriptions/"+f.device+"/disable").header("X-Expected-User",f.user).POST(HttpRequest.BodyPublishers.ofString("{}")).build(),HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(403);
  }
  @Test void validatesEndpointAndPublicAddressesAndBounds()throws Exception{
    for(String invalid:List.of("http://web.push.apple.com/a","https://web.push.apple.com.evil.test/token","https://127.0.0.1/a","https://web.push.apple.com:443/token","https://user@web.push.apple.com/token","https://fcm.googleapis.com/other/token","https://web.push.apple.com/token?url=foo"))assertThatThrownBy(()->PushEndpointPolicy.validate(invalid)).hasMessage("INVALID_PUSH_ENDPOINT");
    for(String invalid:List.of("127.0.0.1","10.1.2.3","169.254.169.254","::1","fc00::1","100.64.0.1"))assertThat(PushEndpointPolicy.isPublic(InetAddress.getByName(invalid))).isFalse();
    var f=fixture();subscribe(f);
    assertThatThrownBy(()->schedule(f,0,System.currentTimeMillis()+700000)).hasMessage("INVALID_REST_END");
    assertThatThrownBy(()->push.test(f.user,id())).hasMessage("PUSH_NOT_SUBSCRIBED");
    push.test(f.user,f.device);assertThatThrownBy(()->push.test(f.user,f.device)).hasMessage("PUSH_RATE_LIMITED");
  }
}
