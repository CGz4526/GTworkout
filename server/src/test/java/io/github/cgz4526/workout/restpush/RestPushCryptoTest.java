package io.github.cgz4526.workout.restpush;
import static org.assertj.core.api.Assertions.*;
import java.security.*;
import java.util.Base64;
import org.junit.jupiter.api.Test;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.bouncycastle.jce.ECNamedCurveTable;
import org.bouncycastle.jce.interfaces.ECPublicKey;
import nl.martijndwars.webpush.*;
class RestPushCryptoTest {
 @Test void encryptsAndSignsWithoutNetwork()throws Exception{
  if(Security.getProvider("BC")==null)Security.addProvider(new BouncyCastleProvider());
  var gen=KeyPairGenerator.getInstance("ECDH","BC");gen.initialize(ECNamedCurveTable.getParameterSpec("prime256v1"));
  var app=gen.generateKeyPair();var device=gen.generateKeyPair();
  String pub=Base64.getUrlEncoder().withoutPadding().encodeToString(Utils.encode((ECPublicKey)app.getPublic()));
  String secret=Base64.getUrlEncoder().withoutPadding().encodeToString(Utils.encode((org.bouncycastle.jce.interfaces.ECPrivateKey)app.getPrivate()));
  assertThat(new RestPushGateway(pub,secret).enabled()).isTrue();
  var service=new PushService(app,"https://gtworkout.top");
  var notification=new Notification("https://web.push.apple.com/synthetic-token",device.getPublic(),new byte[16],"synthetic reminder".getBytes(java.nio.charset.StandardCharsets.UTF_8),30);
  var request=service.preparePost(notification,Encoding.AES128GCM);
  assertThat(request.getFirstHeader("Authorization").getValue()).startsWith("vapid t=");
  assertThat(request.getFirstHeader("Content-Encoding").getValue()).isEqualTo("aes128gcm");
  assertThat(request.getFirstHeader("TTL").getValue()).isEqualTo("30");
  byte[] bytes=org.apache.http.util.EntityUtils.toByteArray(request.getEntity());
  assertThat(new String(bytes,java.nio.charset.StandardCharsets.ISO_8859_1)).doesNotContain("synthetic reminder");assertThat(bytes.length).isGreaterThan(80);
 }
}
