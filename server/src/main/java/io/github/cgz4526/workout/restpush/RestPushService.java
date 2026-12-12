package io.github.cgz4526.workout.restpush;

import jakarta.annotation.PreDestroy;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import io.github.cgz4526.workout.shared.ApiFailure;
import tools.jackson.databind.json.JsonMapper;

@Service
public class RestPushService {
  private final JdbcTemplate db; private final RestPushGateway gateway; private final TransactionTemplate tx;
  private final JsonMapper json;
  private final ExecutorService asyncSender = Executors.newSingleThreadExecutor(r -> {
    var t = new Thread(r, "couple-feed-push");
    t.setDaemon(true);
    return t;
  });
  public RestPushService(JdbcTemplate db,RestPushGateway gateway,PlatformTransactionManager manager,JsonMapper json){this.db=db;this.gateway=gateway;tx=new TransactionTemplate(manager);this.json=json;}
  @PreDestroy void shutdownAsync(){asyncSender.shutdownNow();}
  public record SubscriptionView(String id,boolean enabled) {}
  public record ReminderView(long version,Long endsAt,String state) {}
  private UUID uuid(String value){try{return UUID.fromString(value);}catch(Exception ex){throw new ApiFailure(422,"INVALID_PUSH_INPUT");}}
  private void enabled(){if(!gateway.enabled())throw new ApiFailure(503,"PUSH_NOT_CONFIGURED");}
  private void lock(String user){db.queryForObject("SELECT id FROM app_user WHERE id=? FOR UPDATE",UUID.class,uuid(user));}
  private Map<String,Object> subscription(String user,String device){
    var rows=db.queryForList("SELECT * FROM rest_push_subscription WHERE user_id=? AND device_id=?",uuid(user),uuid(device));
    if(rows.isEmpty())throw new ApiFailure(409,"PUSH_NOT_SUBSCRIBED");return rows.get(0);
  }
  public SubscriptionView status(String user,String device){
    var rows=db.queryForList("SELECT id,enabled FROM rest_push_subscription WHERE user_id=? AND device_id=?",uuid(user),uuid(device));
    return rows.isEmpty()?new SubscriptionView(null,false):new SubscriptionView(rows.get(0).get("id").toString(),Boolean.TRUE.equals(rows.get(0).get("enabled")));
  }
  public SubscriptionView subscribe(String user,String device,String endpoint,String key,String auth,String sessionIdentifier){
    enabled();PushEndpointPolicy.validate(endpoint);uuid(device);
    try{byte[] p=Base64.getUrlDecoder().decode(key),a=Base64.getUrlDecoder().decode(auth);if(p.length!=65||p[0]!=4||a.length!=16||!org.bouncycastle.jce.ECNamedCurveTable.getParameterSpec("prime256v1").getCurve().decodePoint(p).isValid())throw new IllegalArgumentException();}
    catch(Exception ex){throw new ApiFailure(422,"INVALID_PUSH_KEYS");}
    if(sessionIdentifier==null||sessionIdentifier.length()>128)throw new ApiFailure(401,"AUTHENTICATION_REQUIRED");
    return tx.execute(t->{
      lock(user);
      var existing=db.queryForList("SELECT user_id,device_id FROM rest_push_subscription WHERE endpoint=?",endpoint);
      if(!existing.isEmpty()&&(!existing.get(0).get("user_id").toString().equals(user)||!existing.get(0).get("device_id").toString().equals(device)))throw new ApiFailure(409,"PUSH_SUBSCRIPTION_OWNED");
      if(db.queryForObject("SELECT count(*) FROM rest_push_subscription WHERE user_id=?",Integer.class,uuid(user))>=10&&status(user,device).id()==null)throw new ApiFailure(429,"PUSH_DEVICE_LIMIT");
      var recent=db.queryForObject("SELECT count(*) FROM rest_push_subscription WHERE user_id=? AND device_id=? AND enabled AND updated_at>now()-interval '2 seconds'",Integer.class,uuid(user),uuid(device));
      if(recent>0)throw new ApiFailure(429,"PUSH_RATE_LIMITED");
      db.update("INSERT INTO rest_push_subscription(id,user_id,device_id,session_identifier,endpoint,p256dh,auth) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,device_id) DO UPDATE SET session_identifier=excluded.session_identifier,endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth=excluded.auth,enabled=true,updated_at=now()",UUID.randomUUID(),uuid(user),uuid(device),sessionIdentifier,endpoint,key,auth);
      return status(user,device);
    });
  }
  public void disable(String user,String device){tx.executeWithoutResult(t->{lock(user);var rows=db.queryForList("SELECT id FROM rest_push_subscription WHERE user_id=? AND device_id=?",uuid(user),uuid(device));if(rows.isEmpty())return;
    Object id=rows.get(0).get("id");db.update("UPDATE rest_push_subscription SET enabled=false,updated_at=now() WHERE id=?",id);
    db.update("UPDATE rest_push_reminder SET state='CANCELLED',version=version+1,updated_at=now() WHERE subscription_id=? AND state IN ('PENDING','SENDING')",id);
  });}
  public ReminderView get(String user,String session,String device){
    var sub=subscription(user,device);
    var rows=db.queryForList("SELECT version,request_end,state FROM rest_push_reminder WHERE user_id=? AND session_id=? AND subscription_id=?",uuid(user),uuid(session),sub.get("id"));
    if(rows.isEmpty())return new ReminderView(0,null,"NONE");var r=rows.get(0);long end=((Number)r.get("request_end")).longValue();return new ReminderView(((Number)r.get("version")).longValue(),end==0?null:end,r.get("state").toString());
  }
  public ReminderView schedule(String user,String session,String device,String mutation,long expected,Long end,String sessionIdentifier){
    enabled();uuid(mutation);uuid(session);uuid(device);long now=System.currentTimeMillis(),at=end==null?0:end;
    if(expected<0||at<0||at>now+610000)throw new ApiFailure(422,"INVALID_REST_END");
    return tx.execute(t->{lock(user);var sub=subscription(user,device);
      if(!Boolean.TRUE.equals(sub.get("enabled")))throw new ApiFailure(409,"PUSH_NOT_SUBSCRIBED");
      var sessions=db.queryForList("SELECT status,archived,editor_device_id FROM live_session WHERE user_id=? AND id=?",uuid(user),uuid(session));
      if(sessions.isEmpty())throw new ApiFailure(404,"SESSION_NOT_FOUND");var workout=sessions.get(0);
      if(!device.equals(workout.get("editor_device_id").toString()))throw new ApiFailure(409,"EDITOR_DEVICE_MISMATCH");
      if(at>0&&(!"ACTIVE".equals(workout.get("status"))||Boolean.TRUE.equals(workout.get("archived"))))throw new ApiFailure(409,"SESSION_NOT_EDITABLE");
      var old=db.queryForList("SELECT version,mutation_id,request_end FROM rest_push_reminder WHERE user_id=? AND session_id=? AND subscription_id=? FOR UPDATE",uuid(user),uuid(session),sub.get("id"));
      if(!old.isEmpty()&&mutation.equals(old.get(0).get("mutation_id").toString())){
        if(((Number)old.get(0).get("request_end")).longValue()!=at)throw new ApiFailure(409,"IDEMPOTENCY_CONFLICT");return get(user,session,device);
      }
      if(at>0&&at<now-5000)throw new ApiFailure(422,"INVALID_REST_END");
      long version=old.isEmpty()?0:((Number)old.get(0).get("version")).longValue();if(version!=expected)throw new ApiFailure(409,"REST_VERSION_CONFLICT");
      db.update("UPDATE rest_push_subscription SET session_identifier=? WHERE id=?",sessionIdentifier,sub.get("id"));
      db.update("INSERT INTO rest_push_reminder(id,user_id,session_id,subscription_id,version,mutation_id,request_end,ends_at,state) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(session_id,subscription_id) DO UPDATE SET version=excluded.version,mutation_id=excluded.mutation_id,request_end=excluded.request_end,ends_at=excluded.ends_at,state=excluded.state,lease_until=NULL,attempts=0,next_attempt_at=now(),last_error=NULL,updated_at=now()",UUID.randomUUID(),uuid(user),uuid(session),sub.get("id"),version+1,uuid(mutation),at,OffsetDateTime.ofInstant(Instant.ofEpochMilli(at==0?now:at),ZoneOffset.UTC),at==0?"CANCELLED":"PENDING");
      return get(user,session,device);
    });
  }
  public boolean deliverable(String user,String id,long version){return db.queryForObject("SELECT count(*) FROM rest_push_reminder r JOIN rest_push_subscription p ON p.id=r.subscription_id JOIN live_session s ON s.id=r.session_id AND s.user_id=r.user_id WHERE r.id=? AND r.user_id=? AND r.version=? AND r.state IN ('SENDING','SENT') AND r.ends_at>now()-interval '90 seconds' AND r.ends_at<=now() AND p.enabled AND EXISTS(SELECT 1 FROM app_user u WHERE u.id=r.user_id AND u.status='ACTIVE') AND s.status='ACTIVE' AND NOT s.archived AND EXISTS(SELECT 1 FROM spring_session a WHERE a.session_id=p.session_identifier AND a.expiry_time>extract(epoch FROM now())*1000)",Integer.class,uuid(id),uuid(user),version)>0;}
  public void test(String user,String device){
    enabled();var sub=tx.execute(t->{lock(user);var s=subscription(user,device);if(!Boolean.TRUE.equals(s.get("enabled")))throw new ApiFailure(409,"PUSH_NOT_SUBSCRIBED");
      int n=db.update("UPDATE rest_push_subscription SET last_test_at=now() WHERE id=? AND (last_test_at IS NULL OR last_test_at<now()-interval '60 seconds')",s.get("id"));if(n!=1)throw new ApiFailure(429,"PUSH_RATE_LIMITED");return s;});
    int result=gateway.send(sub.get("endpoint").toString(),sub.get("p256dh").toString(),sub.get("auth").toString(),json.writeValueAsString(Map.of("test",true,"expiresAt",System.currentTimeMillis()+30000)),"workout-test",30);
    if(result<200||result>=300)throw new ApiFailure(502,"PUSH_DELIVERY_FAILED");
  }
  /** Bounded poll on a dedicated thread. No remote call holds database locks. */
  public void dispatch(){
    if(!gateway.enabled())return;
    for(int i=0;i<4;i++){
      var claim=tx.execute(t->{
        var rows=db.queryForList("SELECT id,version FROM rest_push_reminder WHERE ((state='PENDING' AND next_attempt_at<=now()) OR (state='SENDING' AND lease_until<now())) AND ends_at<=now() ORDER BY ends_at FOR UPDATE SKIP LOCKED LIMIT 1");
        if(rows.isEmpty())return null;var r=rows.get(0);
        db.update("UPDATE rest_push_reminder SET state='SENDING',lease_until=now()+interval '30 seconds',attempts=attempts+1 WHERE id=?",r.get("id"));return r;
      });
      if(claim==null)return;Object id=claim.get("id");long version=((Number)claim.get("version")).longValue();
      var list=db.queryForList("SELECT r.*,p.endpoint,p.p256dh,p.auth FROM rest_push_reminder r JOIN rest_push_subscription p ON p.id=r.subscription_id WHERE r.id=? AND r.version=? AND r.state='SENDING'",id,version);
      if(list.isEmpty())continue;var r=list.get(0);
      String user=r.get("user_id").toString();
      if(!deliverable(user,id.toString(),version)){db.update("UPDATE rest_push_reminder SET state='EXPIRED',last_error='NO_LONGER_VALID' WHERE id=? AND version=? AND state='SENDING'",id,version);continue;}
      long end=((Number)r.get("request_end")).longValue();
      String payload=json.writeValueAsString(Map.of("id",id.toString(),"version",version,"sessionId",r.get("session_id").toString(),"endsAt",end,"expiresAt",end+90000));
      int ttl=(int)Math.max(15,Math.min(90,(end+90000-System.currentTimeMillis())/1000));
      int status=gateway.send(r.get("endpoint").toString(),r.get("p256dh").toString(),r.get("auth").toString(),payload,id.toString().replace("-", ""),ttl);
      tx.executeWithoutResult(t->{
        if(status==404||status==410)db.update("UPDATE rest_push_subscription SET enabled=false WHERE id=?",r.get("subscription_id"));
        boolean retry=(status==429||status>=500)&&((Number)r.get("attempts")).intValue()<3&&System.currentTimeMillis()<end+45000;
        db.update("UPDATE rest_push_reminder SET state=?,next_attempt_at=now()+interval '3 seconds',lease_until=NULL,last_error=?,updated_at=now() WHERE id=? AND version=? AND state='SENDING'",status>=200&&status<300?"SENT":retry?"PENDING":"FAILED",status>=200&&status<300?null:"HTTP_"+status,id,version);
      });
    }
  }

  /** Asynchronously notify all other active couple accounts with enabled push subscriptions. */
  public void notifyOtherUsers(String excludeUserId, String title, String body, String urlPath, String tag) {
    if (!gateway.enabled() || excludeUserId == null) return;
    UUID excluded;
    try { excluded = UUID.fromString(excludeUserId); } catch (Exception ex) { return; }
    List<Map<String, Object>> targets = db.queryForList(
        "SELECT p.id, p.endpoint, p.p256dh, p.auth " +
        "FROM rest_push_subscription p " +
        "JOIN app_user u ON u.id = p.user_id " +
        "WHERE p.enabled AND u.status = 'ACTIVE' AND p.user_id <> ?",
        excluded
    );
    if (targets.isEmpty()) return;
    String payload = json.writeValueAsString(Map.of(
        "kind", "feed",
        "title", title,
        "body", body,
        "url", urlPath == null ? "feed" : urlPath,
        "tag", tag == null ? "couple-feed" : tag
    ));
    asyncSender.submit(() -> {
      for (var sub : targets) {
        try {
          int status = gateway.send(
              sub.get("endpoint").toString(),
              sub.get("p256dh").toString(),
              sub.get("auth").toString(),
              payload,
              null,
              3600
          );
          if (status == 404 || status == 410) {
            db.update("UPDATE rest_push_subscription SET enabled=false, updated_at=now() WHERE id=?", sub.get("id"));
          }
        } catch (Exception ignored) { /* never block or leak endpoint */ }
      }
    });
  }
}
