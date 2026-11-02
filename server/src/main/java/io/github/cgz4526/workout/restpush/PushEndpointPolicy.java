package io.github.cgz4526.workout.restpush;

import java.net.*;
import java.util.*;
import io.github.cgz4526.workout.shared.ApiFailure;

public final class PushEndpointPolicy {
  private PushEndpointPolicy() {}
  public static URI validate(String endpoint) {
    try {
      if(endpoint==null||endpoint.length()>2048)throw new IllegalArgumentException();
      URI uri=URI.create(endpoint);
      if(!"https".equals(uri.getScheme())||uri.getRawUserInfo()!=null||uri.getFragment()!=null||uri.getPort()!=-1||uri.getRawQuery()!=null)throw new IllegalArgumentException();
      String host=uri.getHost(),path=uri.getRawPath();
      boolean allowed=("web.push.apple.com".equals(host)&&path.startsWith("/"))
        ||("fcm.googleapis.com".equals(host)&&(path.startsWith("/fcm/send/")||path.startsWith("/wp/")))
        ||("updates.push.services.mozilla.com".equals(host)&&path.startsWith("/wpush/"));
      if(!allowed||path.length()<8)throw new IllegalArgumentException();
      return uri;
    }catch(Exception ex){throw new ApiFailure(422,"INVALID_PUSH_ENDPOINT");}
  }
  public static InetAddress[] resolvePublic(String host) throws UnknownHostException {
    if(!Set.of("web.push.apple.com","fcm.googleapis.com","updates.push.services.mozilla.com").contains(host))throw new UnknownHostException("PUSH_HOST_REJECTED");
    var addresses=InetAddress.getAllByName(host);
    for(var address:addresses)if(!isPublic(address))throw new UnknownHostException("PUSH_ADDRESS_REJECTED");
    return addresses;
  }
  public static boolean isPublic(InetAddress address){
    byte[] b=address.getAddress();int first=b[0]&255;
    return !(address.isAnyLocalAddress()||address.isLoopbackAddress()||address.isLinkLocalAddress()||address.isSiteLocalAddress()||address.isMulticastAddress()
      ||(b.length==16&&(first&254)==252)||(b.length==4&&(first==0||first==127||first>=224||(first==100&&((b[1]&255)&192)==64))));
  }
}
