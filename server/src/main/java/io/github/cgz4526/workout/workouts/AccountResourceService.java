package io.github.cgz4526.workout.workouts;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import io.github.cgz4526.workout.shared.ApiFailure;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class AccountResourceService {
  private final JdbcTemplate db;
  private final JsonMapper json;
  public AccountResourceService(JdbcTemplate db, JsonMapper json) { this.db=db; this.json=json; }
  public record View(String key, JsonNode document, long version) {
    @Override public String toString() { return "ResourceView[redacted]"; }
  }
  private void kind(String kind) { if (!List.of("TEMPLATE","WEIGHT").contains(kind)) throw new ApiFailure(422,"INVALID_RESOURCE_KIND"); }
  public List<View> list(String user,String kind) {
    kind(kind);
    return db.query("SELECT resource_key,document,version FROM account_resource WHERE user_id=? AND kind=? ORDER BY resource_key LIMIT 20001",
      (rs,n)->new View(rs.getString(1),json.readTree(rs.getString(2)),rs.getLong(3)),UUID.fromString(user),kind);
  }
  @Transactional
  public View save(String user,String kind,String key,JsonNode body) {
    kind(kind);
    if(key==null||key.isBlank()||key.length()>128||!body.isObject()||!body.path("expectedVersion").isIntegralNumber()||!body.path("expectedVersion").canConvertToLong()) throw invalid();
    long expected=body.path("expectedVersion").asLong(); var document=body.path("document");
    if(expected<0||!document.isObject())throw invalid();
    validate(kind,key,document);
    // Lock the account row to bound concurrent creates and preserve per-account quotas.
    db.queryForObject("SELECT id FROM app_user WHERE id=? FOR UPDATE",UUID.class,UUID.fromString(user));
    var existing=db.query("SELECT resource_key,document,version FROM account_resource WHERE user_id=? AND kind=? AND resource_key=?",
      (rs,n)->new View(rs.getString(1),json.readTree(rs.getString(2)),rs.getLong(3)),UUID.fromString(user),kind,key);
    if(!existing.isEmpty()) {
      var old=existing.get(0);
      if(old.document().equals(document))return old; // Lost-response retry does not add versions.
      if(old.version()!=expected)throw new ApiFailure(409,"RESOURCE_VERSION_CONFLICT");
      db.update("UPDATE account_resource SET document=?::jsonb,version=version+1,updated_at=now() WHERE user_id=? AND kind=? AND resource_key=?",
        document.toString(),UUID.fromString(user),kind,key);
      return new View(key,document,expected+1);
    }
    if(expected!=0)throw new ApiFailure(409,"RESOURCE_VERSION_CONFLICT");
    int count=db.queryForObject("SELECT count(*) FROM account_resource WHERE user_id=? AND kind=?",Integer.class,UUID.fromString(user),kind);
    if(count>=(kind.equals("TEMPLATE")?1000:20000))throw new ApiFailure(429,"RESOURCE_QUOTA_EXCEEDED");
    db.update("INSERT INTO account_resource(user_id,kind,resource_key,document,version) VALUES (?,?,?,?::jsonb,1)",UUID.fromString(user),kind,key,document.toString());
    return new View(key,document,1);
  }
  private void validate(String kind,String key,JsonNode document) {
    if(kind.equals("WEIGHT")) {
      try { if(!key.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")||!LocalDate.parse(key).toString().equals(key)||!key.equals(document.path("date").asString()))throw invalid(); }
      catch(Exception ex){throw invalid();}
      number(document,"weight",0.001,1000,false,true);
      number(document,"updatedAt",0,9999999999999d,true,true);
    } else {
      text(document,"name",100); if(!key.equals(document.path("id").asString())||!document.path("items").isArray()||document.path("items").size()>100)throw invalid();
      if(document.has("archived")&&!document.path("archived").isBoolean())throw invalid();
      for(var item:document.path("items")) {
        text(item,"exerciseId",128); text(item,"exerciseName",100);
        number(item,"defaultSets",1,20,true,true);number(item,"defaultReps",1,100,true,true);
        number(item,"warmupSets",0,10,true,false);number(item,"restSeconds",30,600,true,false);
      }
    }
  }
  private void text(JsonNode n,String field,int max) { var v=n.path(field);if(!v.isString()||v.asString().isBlank()||v.asString().codePointCount(0,v.asString().length())>max)throw invalid(); }
  private void number(JsonNode n,String field,double min,double max,boolean integral,boolean required) {
    if(!required&&!n.has(field))return;var v=n.path(field);double value=v.asDouble(Double.NaN);
    if(!v.isNumber()||!Double.isFinite(value)||value<min||value>max||(integral&&value%1!=0))throw invalid();
  }
  @Transactional
  public JsonNode editExercise(String user,String id,JsonNode body) {
    UUID key;try{key=UUID.fromString(id);}catch(Exception ex){throw invalid();}
    text(body,"name",100);text(body,"bodyPart",32);number(body,"restSeconds",30,600,true,true);number(body,"expectedVersion",1,Long.MAX_VALUE,true,true);
    var rows=db.queryForList("SELECT name,body_part,rest_seconds,version,archived FROM live_exercise WHERE user_id=? AND id=? FOR UPDATE",UUID.fromString(user),key);
    if(rows.isEmpty())throw new ApiFailure(404,"EXERCISE_NOT_FOUND");
    var old=rows.get(0);if(Boolean.TRUE.equals(old.get("archived")))throw new ApiFailure(409,"EXERCISE_ARCHIVED");long version=((Number)old.get("version")).longValue();
    boolean same=old.get("name").equals(body.path("name").asString())&&old.get("body_part").equals(body.path("bodyPart").asString())&&((Number)old.get("rest_seconds")).intValue()==body.path("restSeconds").asInt();
    if(!same) {
      if(version!=body.path("expectedVersion").asLong())throw new ApiFailure(409,"RESOURCE_VERSION_CONFLICT");
      db.update("UPDATE live_exercise SET name=?,body_part=?,rest_seconds=?,version=version+1 WHERE user_id=? AND id=?",body.path("name").asString(),body.path("bodyPart").asString(),body.path("restSeconds").asInt(),UUID.fromString(user),key);version++;
    }
    var result=json.createObjectNode();result.put("id",id);result.put("version",version);return result;
  }
  private ApiFailure invalid(){return new ApiFailure(422,"INVALID_ACCOUNT_RESOURCE");}
}
