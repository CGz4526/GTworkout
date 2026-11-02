package io.github.cgz4526.workout.workouts;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import io.github.cgz4526.workout.shared.ApiFailure;
import tools.jackson.databind.json.JsonMapper;

@Service
public class LibraryCleanupService {
  private final JdbcTemplate db;
  private final WorkoutService workouts;
  private final JsonMapper json;
  public LibraryCleanupService(JdbcTemplate db,WorkoutService workouts,JsonMapper json){this.db=db;this.workouts=workouts;this.json=json;}
  public record Candidate(String id,String name,String bodyPart,long version,String reason) {}
  public record Preview(String fingerprint,int total,int unknown,int duplicate,int archiveCount,int remaining,List<Candidate> candidates) {}
  private record Entry(String id,String name,String bodyPart,long version,String createdAt) {}
  private UUID uuid(String value){try{return UUID.fromString(value);}catch(Exception ex){throw new ApiFailure(422,"INVALID_ARCHIVE_INPUT");}}
  private void lock(String user){db.queryForObject("SELECT id FROM app_user WHERE id=? FOR UPDATE",UUID.class,uuid(user));}
  private List<Entry> entries(String user,boolean locked){return db.query("SELECT id::text,name,body_part,version,created_at::text FROM live_exercise WHERE user_id=? AND NOT archived ORDER BY created_at,id"+(locked?" FOR UPDATE":""),(rs,n)->new Entry(rs.getString(1),rs.getString(2),rs.getString(3),rs.getLong(4),rs.getString(5)),uuid(user));}
  private Preview plan(List<Entry> rows){
    var seen=new HashSet<String>();var candidates=new ArrayList<Candidate>();int unknown=0,duplicate=0;
    for(var row:rows){
      String reason=null;
      if(row.bodyPart().equals("未知")){reason="UNKNOWN_BODY_PART";unknown++;}
      else if(!seen.add(row.name())){reason="EXACT_DUPLICATE";duplicate++;}
      if(reason!=null)candidates.add(new Candidate(row.id(),row.name(),row.bodyPart(),row.version(),reason));
    }
    String fingerprint;
    try{fingerprint=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsString(rows).getBytes(StandardCharsets.UTF_8)));}
    catch(Exception ex){throw new IllegalStateException("Cannot create cleanup fingerprint",ex);}
    return new Preview(fingerprint,rows.size(),unknown,duplicate,candidates.size(),rows.size()-candidates.size(),List.copyOf(candidates));
  }
  public Preview preview(String user){workouts.requireEnabled();return plan(entries(user,false));}
  private void checkReferences(String user,String id){
    int active=db.queryForObject("SELECT count(*) FROM live_session_exercise e JOIN live_session s ON s.user_id=e.user_id AND s.id=e.session_id WHERE e.user_id=? AND e.exercise_id=? AND s.status='ACTIVE' AND NOT s.archived",Integer.class,uuid(user),uuid(id));
    int templates=db.queryForObject("SELECT count(*) FROM account_resource a CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN a.kind='TEMPLATE' THEN a.document->'items' ELSE '[]'::jsonb END) i WHERE a.user_id=? AND a.kind='TEMPLATE' AND COALESCE(a.document->>'archived','false')<>'true' AND i->>'exerciseId'=?",Integer.class,uuid(user),id);
    if(active>0||templates>0)throw new ApiFailure(409,"EXERCISE_STILL_REFERENCED");
  }
  @Transactional
  public Preview apply(String user,String fingerprint){
    workouts.requireEnabled();if(fingerprint==null||!fingerprint.matches("[0-9a-f]{64}"))throw new ApiFailure(422,"INVALID_CLEANUP_INPUT");
    lock(user);var plan=plan(entries(user,true));
    if(!plan.fingerprint().equals(fingerprint))throw new ApiFailure(409,"CLEANUP_PLAN_CHANGED");
    for(var item:plan.candidates())checkReferences(user,item.id());
    for(var item:plan.candidates()){
      int changed=db.update("UPDATE live_exercise SET archived=true,version=version+1 WHERE user_id=? AND id=? AND version=? AND NOT archived",uuid(user),uuid(item.id()),item.version());
      if(changed!=1)throw new ApiFailure(409,"CLEANUP_PLAN_CHANGED");
    }
    return plan(entries(user,false));
  }
  @Transactional
  public WorkoutService.View archiveSession(String user,String id,long expectedVersion){
    workouts.requireEnabled();if(expectedVersion<1)throw new ApiFailure(422,"INVALID_ARCHIVE_INPUT");uuid(id);lock(user);
    var rows=db.queryForList("SELECT status,version,archived FROM live_session WHERE user_id=? AND id=? FOR UPDATE",uuid(user),uuid(id));
    if(rows.isEmpty())throw new ApiFailure(404,"SESSION_NOT_FOUND");var old=rows.get(0);
    if(Boolean.TRUE.equals(old.get("archived")))return workouts.get(user,id);
    if(old.get("status").equals("ACTIVE"))throw new ApiFailure(409,"ACTIVE_SESSION_CANNOT_ARCHIVE");
    if(((Number)old.get("version")).longValue()!=expectedVersion)throw new ApiFailure(409,"VERSION_CONFLICT");
    db.update("UPDATE live_session SET archived=true,version=version+1,updated_at=clock_timestamp() WHERE user_id=? AND id=?",uuid(user),uuid(id));
    return workouts.get(user,id);
  }
  @Transactional
  public WorkoutMapper.ExerciseRow archiveExercise(String user,String id,long expectedVersion){
    workouts.requireEnabled();if(expectedVersion<1)throw new ApiFailure(422,"INVALID_ARCHIVE_INPUT");uuid(id);lock(user);
    var rows=db.queryForList("SELECT name,body_part,rest_seconds,version,archived FROM live_exercise WHERE user_id=? AND id=? FOR UPDATE",uuid(user),uuid(id));
    if(rows.isEmpty())throw new ApiFailure(404,"EXERCISE_NOT_FOUND");var old=rows.get(0);
    if(!Boolean.TRUE.equals(old.get("archived"))){
      if(((Number)old.get("version")).longValue()!=expectedVersion)throw new ApiFailure(409,"RESOURCE_VERSION_CONFLICT");
      checkReferences(user,id);db.update("UPDATE live_exercise SET archived=true,version=version+1 WHERE user_id=? AND id=?",uuid(user),uuid(id));
    }
    return new WorkoutMapper.ExerciseRow(id,(String)old.get("name"),(String)old.get("body_part"),((Number)old.get("rest_seconds")).intValue(),((Number)old.get("version")).longValue()+(Boolean.TRUE.equals(old.get("archived"))?0:1),true);
  }
}
