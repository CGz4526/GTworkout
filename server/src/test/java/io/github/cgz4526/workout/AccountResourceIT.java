package io.github.cgz4526.workout;

import static org.assertj.core.api.Assertions.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import io.github.cgz4526.workout.identity.IdentityService;
import io.github.cgz4526.workout.workouts.AccountResourceService;
import io.github.cgz4526.workout.workouts.WorkoutService;
import io.github.cgz4526.workout.workouts.WorkoutInput;
import io.github.cgz4526.workout.shared.ApiFailure;
import tools.jackson.databind.json.JsonMapper;

@org.springframework.test.context.TestPropertySource(properties="workout.training-write-enabled=true")
class AccountResourceIT extends PostgresTestBase {
  @Autowired AccountResourceService resources;
  @Autowired IdentityService identity;
  @Autowired WorkoutService workouts;
  final JsonMapper json=JsonMapper.builder().build();
  @Test void isolatesAccountsAndRejectsLostUpdatesButReplaysLostResponses() {
    String a=identity.register("res_"+UUID.randomUUID().toString().replace("-","").substring(0,15),"synthetic-resource-password").id();
    String b=identity.register("res_"+UUID.randomUUID().toString().replace("-","").substring(0,15),"synthetic-resource-password").id();
    var first=json.readTree("{\"expectedVersion\":0,\"document\":{\"date\":\"2026-10-29\",\"weight\":70,\"updatedAt\":1}}");
    assertThat(resources.save(a,"WEIGHT","2026-10-29",first).version()).isEqualTo(1);
    assertThat(resources.save(a,"WEIGHT","2026-10-29",first).version()).isEqualTo(1);
    assertThat(resources.list(b,"WEIGHT")).isEmpty();
    var next=json.readTree("{\"expectedVersion\":1,\"document\":{\"date\":\"2026-10-29\",\"weight\":71,\"updatedAt\":2}}");
    assertThat(resources.save(a,"WEIGHT","2026-10-29",next).version()).isEqualTo(2);
    assertThatThrownBy(()->resources.save(a,"WEIGHT","2026-10-29",first)).isInstanceOf(ApiFailure.class);
    assertThat(resources.list(a,"WEIGHT").get(0).document().path("weight").asInt()).isEqualTo(71);
  }
  @Test void validatesDatesAndTemplateBounds() {
    var malformed=json.readTree("{\"expectedVersion\":0,\"document\":{\"date\":\"2026-02-30\",\"weight\":70,\"updatedAt\":1}}");
    assertThatThrownBy(()->resources.save(UUID.randomUUID().toString(),"WEIGHT","2026-02-30",malformed)).isInstanceOf(ApiFailure.class);
    var template=json.readTree("{\"expectedVersion\":0,\"document\":{\"id\":\"test\",\"name\":\"合成\",\"items\":[{\"exerciseId\":\"x\",\"exerciseName\":\"合成\",\"defaultSets\":0,\"defaultReps\":12}]}}");
    assertThatThrownBy(()->resources.save(UUID.randomUUID().toString(),"TEMPLATE","test",template)).isInstanceOf(ApiFailure.class);
  }
  @Test void editsExerciseWithVersionAndKeepsOtherAccountsIsolated() throws Exception {
    String a=identity.register("ex_"+UUID.randomUUID().toString().replace("-","").substring(0,15),"synthetic-resource-password").id();
    String id=UUID.randomUUID().toString();
    String create="{\"id\":\""+id+"\",\"mutationId\":\""+UUID.randomUUID()+"\",\"name\":\"合成动作\",\"bodyPart\":\"腿\",\"restSeconds\":150}";
    workouts.createExercise(a,WorkoutInput.readExercise(new java.io.ByteArrayInputStream(create.getBytes(java.nio.charset.StandardCharsets.UTF_8))));
    var edit=json.readTree("{\"expectedVersion\":1,\"name\":\"更新动作\",\"bodyPart\":\"腿\",\"restSeconds\":180}");
    assertThat(resources.editExercise(a,id,edit).path("version").asLong()).isEqualTo(2);
    assertThat(resources.editExercise(a,id,edit).path("version").asLong()).isEqualTo(2);
    assertThatThrownBy(()->resources.editExercise(UUID.randomUUID().toString(),id,edit)).isInstanceOf(ApiFailure.class);
    var stale=json.readTree("{\"expectedVersion\":1,\"name\":\"迟到编辑\",\"bodyPart\":\"腿\",\"restSeconds\":150}");
    assertThatThrownBy(()->resources.editExercise(a,id,stale)).isInstanceOf(ApiFailure.class);
  }
}
