# API smoke test for the platform + CloseChase. Run against `wrangler pages dev` on :8788 with
# CLOSECHASE_ENABLED=true and DODO_PAYMENTS_WEBHOOK_KEY=whsec_<base64 of local-test-secret-0123456789abcd> in .dev.vars,
# plus the email settings and fake email server described in scripts/smoke-stages.py (sign-up needs the emailed link).
# Usage: python3 scripts/smoke-closechase.py
import json, time, hmac, hashlib, base64, urllib.request, http.cookiejar, sys, re
B="http://localhost:8788"
SECRET=base64.b64encode(b"local-test-secret-0123456789abcd")
fails=0
class Client:
    # Session cookie is Secure; urllib drops it over http, so carry it by hand.
    def __init__(self): self.cookie=""
    def open(self, req):
        if self.cookie: req.add_header("Cookie", self.cookie)
        r=urllib.request.urlopen(req)
        sc=r.headers.get("Set-Cookie")
        if sc: self.cookie=sc.split(";")[0]
        return r
def client(): return Client()
def call(op, method, path, body=None, headers=None):
    data=None if body is None else (body if isinstance(body,bytes) else json.dumps(body).encode())
    req=urllib.request.Request(B+path, data=data, method=method, headers={"Content-Type":"application/json", **(headers or {})})
    try:
        r=op.open(req); return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")
def check(name, cond, extra=""):
    global fails
    print(("PASS " if cond else "FAIL ")+name, "" if cond else extra)
    if not cond: fails+=1
def hook(evt_id, payload):
    raw=json.dumps(payload).encode(); ts=str(int(time.time()))
    sig=base64.b64encode(hmac.new(base64.b64decode(SECRET), f"{evt_id}.{ts}.".encode()+raw, hashlib.sha256).digest()).decode()
    return call(client(),"POST","/api/billing/webhook",raw,{"webhook-id":evt_id,"webhook-timestamp":ts,"webhook-signature":"v1,"+sig})

def confirm(c, email):
    mail=[json.loads(l) for l in open("/tmp/smoke/mail.jsonl") if json.loads(l)["to"]==[email]][-1]
    return call(c,"POST","/api/auth/verify",{"token":re.search(r"/verify\?token=(\S+)", mail["text"]).group(1)})[0]
a,b=client(),client(); t=str(int(time.time()))
s,_=call(a,"POST","/api/auth/signup",{"email":f"a{t}@x.com","password":"password-123","name":"A"}); check("signup A",s==202 and confirm(a,f"a{t}@x.com")==200)
s,_=call(b,"POST","/api/auth/signup",{"email":f"b{t}@x.com","password":"password-123","name":"B"}); check("signup B",s==202 and confirm(b,f"b{t}@x.com")==200)
s,me=call(a,"GET","/api/auth/me"); check("me entitlements", me.get("entitlements")=={"payments":"free","closechase":"free"} and me["features"]["closechase"] is True, me)
aid=me["user"]["id"]
s,dt=call(a,"GET","/api/closechase/doc-types"); check("builtin doc types", len(dt["docTypes"])==9 and dt["canAddCustom"] is False)
s,_=call(a,"POST","/api/closechase/doc-types",{"name":"VAT return"}); check("custom type blocked on free",s==402)
s,c=call(a,"POST","/api/closechase/clients",{"name":"ABC Consulting","contactEmail":"ap@abc.com","requirements":["bank_statements","sales_invoices","bogus"]}); check("create client",s==201,c)
cid=c["id"]
s,_=call(a,"POST","/api/closechase/clients",{"name":"Second"}); check("free limit 1 client",s==402)
s,_=call(a,"POST","/api/closechase/clients",{"name":"X","contactEmail":"bad"}); check("bad email rejected",s==400)
s,d=call(a,"GET",f"/api/closechase/clients/{cid}"); check("client detail drops unknown doc type", [r["id"] for r in d["requirements"]]==["bank_statements","sales_invoices"], d)
s,y=call(a,"POST","/api/closechase/cycles",{"clientId":cid,"period":"2026-11","dueAt":"2026-12-01"}); check("create cycle",s==201,y)
yid=y["id"]
s,_=call(a,"POST","/api/closechase/cycles",{"clientId":cid,"period":"2026-11","dueAt":"2026-12-01"}); check("duplicate cycle 409",s==409)
s,_=call(a,"POST","/api/closechase/cycles",{"clientId":cid,"period":"2026-13","dueAt":"2026-12-01"}); check("bad period 400",s==400)
s,cy=call(a,"GET",f"/api/closechase/cycles/{yid}"); check("cycle has 2 requests", len(cy["requests"])==2 and cy["progress"]["total"]==0)
r1,r2=[r["id"] for r in cy["requests"]]
call(a,"PATCH",f"/api/closechase/requests/{r1}",{"status":"requested"})
s,cy=call(a,"GET",f"/api/closechase/cycles/{yid}"); check("past due request shows overdue", [r["effective_status"] for r in cy["requests"] if r["id"]==r1]==["overdue"], cy["requests"])
s,p=call(a,"PATCH",f"/api/closechase/requests/{r1}",{"status":"received"}); check("received not complete", p["progress"]["complete"] is False)
call(a,"PATCH",f"/api/closechase/requests/{r2}",{"status":"accepted"})
s,p=call(a,"PATCH",f"/api/closechase/requests/{r1}",{"status":"accepted"}); check("all accepted completes", p["progress"]["complete"] is True)
s,cy=call(a,"GET",f"/api/closechase/cycles/{yid}"); check("cycle status complete", cy["cycle"]["status"]=="complete")
s,_=call(a,"PATCH",f"/api/closechase/requests/{r1}",{"status":"bogus"}); check("bad status 400",s==400)
s,dash=call(a,"GET","/api/closechase/dashboard?from=2026-11&to=2026-11"); check("dashboard", dash["stats"]["clients"]==1 and dash["stats"]["completionRate"]==100 and len(dash["activity"])>0, dash["stats"])
s,dash=call(a,"GET","/api/closechase/dashboard?from=2027-01&to=2027-12"); check("dashboard date filter", dash["stats"]["requested"]==0)
# tenant isolation
check("B cannot read A client", call(b,"GET",f"/api/closechase/clients/{cid}")[0]==404)
check("B cannot edit A client", call(b,"PATCH",f"/api/closechase/clients/{cid}",{"name":"pwn"})[0]==404)
check("B cannot read A cycle", call(b,"GET",f"/api/closechase/cycles/{yid}")[0]==404)
check("B cannot change A request", call(b,"PATCH",f"/api/closechase/requests/{r1}",{"status":"rejected"})[0]==404)
check("B cannot start cycle on A client", call(b,"POST","/api/closechase/cycles",{"clientId":cid,"period":"2026-12","dueAt":"2027-01-10"})[0]==404)
s,lst=call(b,"GET","/api/closechase/clients"); check("B list empty", lst["clients"]==[])
s,dash=call(b,"GET","/api/closechase/dashboard"); check("B dashboard empty", dash["stats"]["clients"]==0 and dash["activity"]==[])
check("anon 401", call(client(),"GET","/api/closechase/clients")[0]==401)
# archive / restore
check("archive", call(a,"PATCH",f"/api/closechase/clients/{cid}",{"archived":True})[0]==200)
check("now can add 1 client", call(a,"POST","/api/closechase/clients",{"name":"Second"})[0]==201)
check("restore blocked by limit", call(a,"PATCH",f"/api/closechase/clients/{cid}",{"archived":False})[0]==402)
check("cycle on archived client 409", call(a,"POST","/api/closechase/cycles",{"clientId":cid,"period":"2026-12","dueAt":"2027-01-10"})[0]==409)
# billing
check("cc checkout unconfigured 503", call(a,"POST","/api/billing/checkout",{"product":"closechase","plan":"pro"})[0]==503)
check("cc checkout bad plan 400", call(a,"POST","/api/billing/checkout",{"product":"closechase","plan":"starter"})[0]==400)
meta={"website_user_id":aid,"org_id":f"org_{aid}","product":"closechase","plan":"pro"}
s,_=hook(f"evt1{t}",{"type":"subscription.active","data":{"subscription_id":"sub_1","metadata":meta}}); check("webhook active",s==200)
s,d=hook(f"evt1{t}",{"type":"subscription.active","data":{"subscription_id":"sub_1","metadata":meta}}); check("duplicate webhook ignored",d.get("duplicate") is True)
s,me=call(a,"GET","/api/auth/me"); check("closechase pro granted, payments untouched", me["entitlements"]=={"payments":"free","closechase":"pro"}, me)
check("restore now allowed", call(a,"PATCH",f"/api/closechase/clients/{cid}",{"archived":False})[0]==200)
check("custom type allowed on pro", call(a,"POST","/api/closechase/doc-types",{"name":"VAT return"})[0]==201)
check("checkout while subscribed 409", call(a,"POST","/api/billing/checkout",{"product":"closechase","plan":"firm"})[0]==409)
hook(f"evt2{t}",{"type":"subscription.on_hold","data":{"metadata":meta}})
s,me=call(a,"GET","/api/auth/me"); check("on_hold keeps plan in grace", me["entitlements"]["closechase"]=="pro")
hook(f"evt3{t}",{"type":"subscription.cancelled","data":{"metadata":meta}})
s,me=call(a,"GET","/api/auth/me"); check("cancelled drops to free", me["entitlements"]["closechase"]=="free")
# org spoof: metadata org of B with user A must not grant B
_,meb=call(b,"GET","/api/auth/me")
hook(f"evt4{t}",{"type":"subscription.active","data":{"metadata":{**meta,"org_id":f"org_{meb['user']['id']}"}}})
s,meb=call(b,"GET","/api/auth/me"); check("foreign org_id in metadata ignored", meb["entitlements"]["closechase"]=="free")
# legacy payments webhook (no product)
hook(f"evt5{t}",{"type":"subscription.active","data":{"metadata":{"website_user_id":meb["user"]["id"],"plan":"growth"}}})
s,meb=call(b,"GET","/api/auth/me"); check("legacy webhook grants payments", meb["entitlements"]["payments"]=="growth" and meb["user"]["plan"]=="growth" and meb["entitlements"]["closechase"]=="free", meb)
# payments run still works
orders=open("e2e/fixtures/orders.csv").read(); stripe=open("e2e/fixtures/stripe.csv").read()
s,r=call(a,"POST","/api/runs",{"shopifyCsv":orders,"gatewayCsv":stripe}); check("payments run on free",s==201,r)
s,r=call(a,"POST","/api/runs",{"shopifyCsv":orders,"gatewayCsv":stripe}); check("payments free limit still 402",s==402)
print("FAILS",fails); sys.exit(1 if fails else 0)
