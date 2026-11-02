package io.github.cgz4526.workout.restpush;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.util.concurrent.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class RestPushDispatcher {
  private final RestPushService service;private final boolean enabled;
  private final ScheduledExecutorService executor=Executors.newSingleThreadScheduledExecutor(r->{var t=new Thread(r,"rest-push-dispatch");t.setDaemon(true);return t;});
  public RestPushDispatcher(RestPushService service,@Value("${workout.rest-push.dispatch-enabled:true}")boolean enabled){this.service=service;this.enabled=enabled;}
  @PostConstruct void start(){if(enabled)executor.scheduleWithFixedDelay(()->{try{service.dispatch();}catch(Exception ex){/* bounded next poll; never log endpoint or keys */}},2,2,TimeUnit.SECONDS);}
  @PreDestroy void stop(){executor.shutdownNow();}
}
