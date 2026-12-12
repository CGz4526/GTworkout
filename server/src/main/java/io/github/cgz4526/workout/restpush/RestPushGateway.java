package io.github.cgz4526.workout.restpush;

import java.security.Security;
import java.nio.charset.StandardCharsets;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import nl.martijndwars.webpush.*;
import org.apache.http.client.config.RequestConfig;
import org.apache.http.impl.client.HttpClients;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Encrypt with the reviewed library; transport pins DNS validation to the actual connection. */
@Component
public class RestPushGateway {
  private final String publicKey;
  private final PushService service;
  static { if(Security.getProvider("BC")==null) Security.addProvider(new BouncyCastleProvider()); }
  public RestPushGateway(@Value("${workout.rest-push.public-key:}") String pub,
      @Value("${workout.rest-push.private-key:}") String secret) {
    publicKey=pub;
    try{service=pub.isBlank()||secret.isBlank()?null:new PushService(pub,secret,"https://gtworkout.top");if(service!=null&&!Utils.verifyKeyPair(service.getPrivateKey(),service.getPublicKey()))throw new IllegalArgumentException();}
    catch(Exception ex){throw new IllegalStateException("Invalid rest push key configuration");}
  }
  public boolean enabled(){return service!=null;}
  public String publicKey(){return enabled()?publicKey:"";}
  public int send(String endpoint,String key,String auth,String payload,String topic,int ttl){
    if(service==null)return 503;
    try {
      PushEndpointPolicy.validate(endpoint);
      var builder=Notification.builder().endpoint(endpoint).userPublicKey(key).userAuth(auth).payload(payload).ttl(Math.max(0,Math.min(3600,ttl))).urgency(Urgency.HIGH);
      if(topic!=null&&!topic.isBlank())builder.topic(topic);
      var notification=builder.build();
      var request=service.preparePost(notification,Encoding.AES128GCM);
      PushEndpointPolicy.validate(request.getURI().toString());
      var config=RequestConfig.custom().setConnectTimeout(4000).setSocketTimeout(4000).setConnectionRequestTimeout(1000).build();
      try(var client=HttpClients.custom().setDnsResolver(PushEndpointPolicy::resolvePublic).setDefaultRequestConfig(config).disableRedirectHandling().disableAutomaticRetries().build();
          var response=client.execute(request)) {return response.getStatusLine().getStatusCode();}
    }catch(Exception ex){return 599;} // Endpoints/auth material must never reach exception logs.
  }
}
