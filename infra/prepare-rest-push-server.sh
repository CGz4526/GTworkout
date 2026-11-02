#!/usr/bin/env bash
# Run only within the separately approved server push configuration operation.
set -euo pipefail
umask 077
[[ $(id -u) == 0 ]]
command -v openssl > /dev/null
command -v python3 > /dev/null
install -d -m 0700 /opt/workout/config
if [[ ! -e /opt/workout/config/rest-push-key.pem ]]; then
  [[ ! -e /opt/workout/config/push-public-key && ! -e /opt/workout/config/push-private-key ]]
  openssl ecparam -name prime256v1 -genkey -noout -out /opt/workout/config/rest-push-key.pem
fi
[[ $(stat -c '%a' /opt/workout/config/rest-push-key.pem) == 600 ]]
python3 - <<'PY'
import base64,os,subprocess
root='/opt/workout/config/'
def run(args):return subprocess.check_output(['openssl','ec','-in',root+'rest-push-key.pem']+args,stderr=subprocess.DEVNULL)
def tlv(data,pos=0):
 tag=data[pos];pos+=1;n=data[pos];pos+=1
 if n&128:
  count=n&127;n=int.from_bytes(data[pos:pos+count],'big');pos+=count
 return tag,data[pos:pos+n],pos+n
_,seq,_=tlv(run(['-outform','DER']))
_,_,pos=tlv(seq)
tag,secret,_=tlv(seq,pos)
assert tag==4 and len(secret)==32
public=run(['-pubout','-conv_form','uncompressed','-outform','DER'])[-65:]
assert len(public)==65 and public[0]==4
for filename,value in [('push-public-key',public),('push-private-key',secret)]:
 encoded=base64.urlsafe_b64encode(value).rstrip(b'=')
 path=root+filename
 if os.path.exists(path):
  with open(path,'rb') as f:assert f.read().strip()==encoded,'Existing key mismatch; nothing overwritten'
  assert os.stat(path).st_mode&0o777==0o600
 else:
  fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
  with os.fdopen(fd,'wb') as f:f.write(encoded+b'\n')
print('PUSH_KEYS_READY_ROOT_ONLY_NO_KEY_OUTPUT')
PY
