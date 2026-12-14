# API smoke test for CloseChase stages 3 to 7: upload links, files, email, reminders settings, reports, billing, team, reset.
# Needs `wrangler pages dev dist --port 8788 --persist-to .wrangler/state --r2=DOCS` with .dev.vars holding
# CLOSECHASE_ENABLED=true, WEBSITE_URL=http://localhost:8788, UPLOAD_LINK_SECRET (32+ chars), RESEND_API_KEY=test,
# EMAIL_API_URL=http://127.0.0.1:8799/emails, DODO_PAYMENTS_API_KEY=test, and DODO_PAYMENTS_WEBHOOK_KEY and
# RESEND_WEBHOOK_SECRET both whsec_<base64 of local-test-secret-0123456789abcd>.
# A fake email server must append each JSON body it receives (plus an "id") as one line to /tmp/smoke/mail.jsonl.
# Usage: python3 scripts/smoke-stages.py
import json, time, hmac, hashlib, base64, urllib.request, sys, uuid, re, subprocess
B="http://localhost:8788"; SECRET=base64.b64encode(b"local-test-secret-0123456789abcd"); fails=0
class Client:
    def __init__(self): self.cookie=""
    def open(self, req):
        if self.cookie: req.add_header("Cookie", self.cookie)
        r=urllib.request.urlopen(req); sc=r.headers.get("Set-Cookie")
        if sc: self.cookie=sc.split(";")[0]
        return r
def call(op, method, path, body=None, headers=None, raw=False):
    data=None if body is None else (body if isinstance(body,bytes) else json.dumps(body).encode())
    h={"Content-Type":"application/json", **(headers or {})}
    req=urllib.request.Request(B+path, data=data, method=method, headers=h)
    try:
        r=op.open(req); b=r.read()
        return (r.status, b, dict(r.headers)) if raw else (r.status, json.loads(b or b"{}"))
    except urllib.error.HTTPError as e:
        b=e.read(); return (e.code, b, {}) if raw else (e.code, json.loads(b or b"{}"))
def check(name, cond, extra=""):
    global fails; print(("PASS " if cond else "FAIL ")+name, "" if cond else extra); fails+= 0 if cond else 1
def signed(evt_id, payload, prefix="webhook"):
    raw=json.dumps(payload).encode(); ts=str(int(time.time()))
    sig=base64.b64encode(hmac.new(base64.b64decode(SECRET), f"{evt_id}.{ts}.".encode()+raw, hashlib.sha256).digest()).decode()
    return raw, {f"{prefix}-id":evt_id, f"{prefix}-timestamp":ts, f"{prefix}-signature":"v1,"+sig}
def hook(evt_id, payload): raw,h=signed(evt_id,payload); return call(Client(),"POST","/api/billing/webhook",raw,h)
def upload(token, request_id, files):
    bnd=uuid.uuid4().hex; parts=[f'--{bnd}\r\nContent-Disposition: form-data; name="requestId"\r\n\r\n{request_id}\r\n'.encode()]
    for name,data in files: parts.append(f'--{bnd}\r\nContent-Disposition: form-data; name="files"; filename="{name}"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode()+data+b"\r\n")
    parts.append(f"--{bnd}--\r\n".encode())
    return call(Client(),"POST",f"/api/upload/{token}",b"".join(parts),{"Content-Type":f"multipart/form-data; boundary={bnd}"})
def mails():
    try: return [json.loads(l) for l in open("/tmp/smoke/mail.jsonl")]
    except FileNotFoundError: return []
def signup(email, pw="password-123"):
    # Sign-up gives no session; the emailed link confirms the address and signs in.
    c=Client(); call(c,"POST","/api/auth/signup",{"email":email,"password":pw,"name":email.split("@")[0]})
    tok=re.search(r"/verify\?token=(\S+)", [x for x in mails() if x["to"]==[email]][-1]["text"]).group(1)
    call(c,"POST","/api/auth/verify",{"token":tok}); return c
# Start clean: empty fake mailbox and rate-limit counters left by earlier runs (local database only).
open("/tmp/smoke/mail.jsonl","w").close()
subprocess.run(["npx","wrangler","d1","execute","DB","--local","--persist-to",".wrangler/state","--command","DELETE FROM rate_limits"],capture_output=True)
t=str(int(time.time())); PDF=b"%PDF-1.7 bank statement "+t.encode()
a=signup(f"a{t}@x.com"); b=signup(f"b{t}@x.com")
aid=call(a,"GET","/api/auth/me")[1]["user"]["id"]
pro={"website_user_id":aid,"product":"closechase","plan":"pro"}
hook(f"e1{t}",{"type":"subscription.active","data":{"subscription_id":f"sub_A{t}","customer":{"customer_id":"cus_A"},"metadata":pro}})
check("A on pro", call(a,"GET","/api/auth/me")[1]["entitlements"]["closechase"]=="pro")
_,c=call(a,"POST","/api/closechase/clients",{"name":"ABC","contactEmail":f"client{t}@abc.com","requirements":["bank_statements","sales_invoices"]})
cid=c["id"]; _,y=call(a,"POST","/api/closechase/cycles",{"clientId":cid,"period":"2026-12","dueAt":"2027-01-10"}); yid=y["id"]
# ---- stage 4: request email
s,_=call(a,"POST",f"/api/closechase/cycles/{yid}/send"); check("send request",s==200,_)
m=[x for x in mails() if x["to"]==[f"client{t}@abc.com"]]; check("request email captured", len(m)==1 and "Bank statements" in m[0]["text"], m)
check("List-Unsubscribe header", "List-Unsubscribe" in (m[0]["headers"] or {}))
url=re.search(r"http://localhost:8788/upload/(\S+)", m[0]["text"]).group(1); token=url.split("?")[0]
s,_=call(a,"POST",f"/api/closechase/cycles/{yid}/send"); check("second send blocked (no duplicate)",s==409)
check("still one email", len([x for x in mails() if x["to"]==[f"client{t}@abc.com"]])==1)
# ---- stage 3: public page + upload
s,pub=call(Client(),"GET",f"/api/upload/{token}"); check("public view", s==200 and len(pub["requests"])==2 and all(r["status"]=="requested" for r in pub["requests"]), pub)
check("public view hides internal ids of org", "orgId" not in pub and "cycleId" not in json.dumps(pub))
rq={r["name"]:r["id"] for r in pub["requests"]}
s,u=upload(token, rq["Bank statements"], [("stmt.pdf",PDF)]); check("upload pdf 201", s==201 and u["stored"]==["stmt.pdf"], u)
s,u=upload(token, rq["Bank statements"], [("again.pdf",PDF)]); check("duplicate detected", s==200 and u["duplicates"]==["again.pdf"], u)
s,u=upload(token, rq["Bank statements"], [("evil.pdf",b"MZ\x90\x00 not a pdf")]); check("disguised file 422", s==422, u)
s,u=upload(token, rq["Bank statements"], [("x.html",b"<script>")]); check("html blocked 422", s==422)
s,u=upload(token, "not-a-request", [("stmt.pdf",PDF)]); check("unknown request 404", s==404)
s,u=upload(token[:-2]+"xx", rq["Bank statements"], [("stmt.pdf",PDF)]); check("tampered token 404", s==404)
conf=[x for x in mails() if x["subject"].startswith("Received")]; check("upload confirmation email", len(conf)==1 and "Sales invoices" in conf[0]["text"])
_,cy=call(a,"GET",f"/api/closechase/cycles/{yid}")
bank=[r for r in cy["requests"] if r["doc_name"]=="Bank statements"][0]; check("status received, not complete", bank["status"]=="received" and cy["progress"]["complete"] is False)
fid=cy["files"][0]["id"]
s,body,h=call(a,"GET",f"/api/closechase/files/{fid}",raw=True); check("owner download", s==200 and body==PDF and "attachment" in h.get("Content-Disposition","") and h.get("Content-Type")=="application/octet-stream", h)
check("other org cannot download", call(b,"GET",f"/api/closechase/files/{fid}",raw=True)[0]==404)
check("anon cannot download", call(Client(),"GET",f"/api/closechase/files/{fid}",raw=True)[0]==401)
check("other org cannot see links/send", call(b,"POST",f"/api/closechase/cycles/{yid}/links")[0]==404 and call(b,"POST",f"/api/closechase/cycles/{yid}/send")[0]==404)
# reject + replace
call(a,"PATCH",f"/api/closechase/requests/{bank['id']}",{"status":"rejected","note":"Page 2 missing"})
_,pub=call(Client(),"GET",f"/api/upload/{token}"); r=[x for x in pub["requests"] if x["name"]=="Bank statements"][0]
check("client sees rejection note", r["status"]=="rejected" and r["note"]=="Page 2 missing" and r["canUpload"])
s,u=upload(token, rq["Bank statements"], [("stmt-v2.pdf",PDF+b" v2")]); _,cy=call(a,"GET",f"/api/closechase/cycles/{yid}")
check("replacement is version 2", s==201 and max(f["version"] for f in cy["files"])==2)
call(a,"PATCH",f"/api/closechase/requests/{bank['id']}",{"status":"accepted"})
s,u=upload(token, rq["Bank statements"], [("late.pdf",PDF+b" late")]); check("accepted doc refuses uploads", s==409)
# revoke
_,cy=call(a,"GET",f"/api/closechase/cycles/{yid}"); lid=cy["links"][0]["id"]
check("revoke link", call(a,"DELETE",f"/api/closechase/links/{lid}")[0]==200)
check("revoked token dead", call(Client(),"GET",f"/api/upload/{token}")[0]==404)
s,nl=call(a,"POST",f"/api/closechase/cycles/{yid}/links"); newtok=nl["url"].split("/upload/")[1]
check("new link works", newtok!=token and call(Client(),"GET",f"/api/upload/{newtok}")[0]==200)
_,cz=call(a,"POST","/api/closechase/cycles",{"clientId":cid,"period":"2026-10","dueAt":"2026-12-30"})
_,lz=call(a,"POST",f"/api/closechase/cycles/{cz['id']}/links"); _,pz=call(Client(),"GET",f"/api/upload/{lz['url'].split('/upload/')[1]}")
check("copied link alone requests the documents", len(pz["requests"])==2 and all(r["canUpload"] for r in pz["requests"]), pz)
# completion email
sales=[r for r in cy["requests"] if r["doc_name"]=="Sales invoices"][0]
call(a,"PATCH",f"/api/closechase/requests/{sales['id']}",{"status":"accepted"})
done=[x for x in mails() if x["subject"].startswith("Collection complete")]; check("completion email to owner", len(done)==1 and done[0]["to"]==[f"a{t}@x.com"], done)
call(a,"PATCH",f"/api/closechase/requests/{sales['id']}",{"status":"under_review"}); call(a,"PATCH",f"/api/closechase/requests/{sales['id']}",{"status":"accepted"})
check("completion email sent once per completion", len([x for x in mails() if x["subject"].startswith("Collection complete")])==2)
# ---- stage 7: reports
s,rep=call(a,"GET","/api/closechase/reports?period=2026-12"); check("summary report", s==200 and rep["totals"]["complete"]==1, rep)
s,csv,h=call(a,"GET","/api/closechase/reports?period=2026-12&format=csv",raw=True); check("summary CSV", s==200 and csv.startswith(b"Client,Period") and b"ABC" in csv)
s,csv,_=call(a,"GET",f"/api/closechase/cycles/{yid}/report",raw=True); check("cycle CSV", s==200 and b"Bank statements" in csv)
check("free plan: no reports", call(b,"GET","/api/closechase/reports?period=2026-12")[0]==402)
# ---- unsubscribe + bounce
_,y2=call(a,"POST","/api/closechase/cycles",{"clientId":cid,"period":"2027-01","dueAt":"2027-02-10"})
check("one-click unsubscribe", call(Client(),"POST",f"/api/upload/{newtok}/unsubscribe")[0]==200)
check("suppressed contact not emailed", call(a,"POST",f"/api/closechase/cycles/{y2['id']}/send")[0]==409)
_,c2=call(a,"POST",f"/api/closechase/clients",{"name":"Bouncy","contactEmail":f"bounce{t}@abc.com","requirements":["tax_documents"]})
_,y3=call(a,"POST","/api/closechase/cycles",{"clientId":c2["id"],"period":"2026-12","dueAt":"2027-01-10"})
call(a,"POST",f"/api/closechase/cycles/{y3['id']}/send"); mid=[x for x in mails() if x["to"]==[f"bounce{t}@abc.com"]][0]["id"]
raw,h=signed(f"r1{t}",{"type":"email.bounced","data":{"email_id":mid}},"svix")
check("resend bounce webhook", call(Client(),"POST","/api/email/webhook",raw,h)[0]==200)
raw,h=signed(f"r2{t}",{"type":"email.bounced","data":{"email_id":mid}},"svix"); h["svix-signature"]="v1,AAAA"
check("resend bad signature 401", call(Client(),"POST","/api/email/webhook",raw,h)[0]==401)
_,y4=call(a,"POST","/api/closechase/cycles",{"clientId":c2["id"],"period":"2027-01","dueAt":"2027-02-10"})
check("bounced address suppressed", call(a,"POST",f"/api/closechase/cycles/{y4['id']}/send")[0]==409)
# reminder settings
check("custom reminders on pro", call(a,"PATCH",f"/api/closechase/clients/{cid}",{"reminderDays":[2,5],"remindersPaused":False})[0]==200)
_,cd=call(a,"GET",f"/api/closechase/clients/{cid}"); check("reminder days saved", cd["reminders"]["days"]==[2,5])
check("bad reminder days 400", call(a,"PATCH",f"/api/closechase/clients/{cid}",{"reminderDays":[0]})[0]==400)
_,bc=call(b,"POST","/api/closechase/clients",{"name":"B1","requirements":["other"]})
check("free: custom reminders 402", call(b,"PATCH",f"/api/closechase/clients/{bc['id']}",{"reminderDays":[2]})[0]==402)
call(b,"POST","/api/closechase/cycles",{"clientId":bc["id"],"period":"2026-11","dueAt":"2026-12-30"})
check("free: 1 collection a month", call(b,"POST","/api/closechase/cycles",{"clientId":bc["id"],"period":"2026-12","dueAt":"2026-12-30"})[0]==402)
# ---- stage 5: billing
s,bl=call(a,"GET","/api/billing"); check("billing overview", s==200 and any(x["product"]=="closechase" and x["plan"]=="pro" for x in bl["subscriptions"]), bl)
hook(f"p1{t}",{"type":"payment.succeeded","data":{"payment_id":f"pay_{t}","subscription_id":f"sub_A{t}","total_amount":5900,"currency":"USD"}})
hook(f"p2{t}",{"type":"refund.succeeded","data":{"refund_id":f"ref_{t}","payment_id":f"pay_{t}","subscription_id":f"sub_A{t}","amount":5900,"currency":"USD"}})
_,bl=call(a,"GET","/api/billing"); check("payment + refund history", sorted(p["kind"] for p in bl["payments"])==["payment","refund"] and bl["payments"][0]["amount_cents"]==5900, bl["payments"])
check("refund keeps plan (until cancel)", call(a,"GET","/api/auth/me")[1]["entitlements"]["closechase"]=="pro")
check("manage without sub 404", call(b,"POST","/api/billing/manage",{"product":"closechase","action":"cancel"})[0]==404)
check("manage Dodo down -> 502 not crash", call(a,"POST","/api/billing/manage",{"product":"closechase","action":"portal"})[0] in (502,503))
check("same-plan change 400", call(a,"POST","/api/billing/manage",{"product":"closechase","action":"change","plan":"pro"})[0]==400)
# ---- stage 7: team
check("pro: no seats", call(a,"POST","/api/team",{"email":f"c{t}@x.com"})[0]==402)
hook(f"e2{t}",{"type":"subscription.plan_changed","data":{"subscription_id":f"sub_A{t}","metadata":{**pro,"plan":"firm"}}})
s,inv=call(a,"POST","/api/team",{"email":f"c{t}@x.com","role":"member"}); check("firm: invite", s==201 and inv["emailed"], inv)
jt=re.search(r"/join\?token=(\S+)", [x for x in mails() if x["to"]==[f"c{t}@x.com"]][0]["text"]).group(1)
cc=signup(f"c{t}@x.com")
check("wrong user cannot accept", call(b,"POST","/api/team/accept",{"token":jt})[0]==403)
check("invitee accepts", call(cc,"POST","/api/team/accept",{"token":jt})[0]==200)
check("invite single use", call(cc,"POST","/api/team/accept",{"token":jt})[0]==404)
_,lst=call(cc,"GET","/api/closechase/clients"); check("member sees team clients", any(x["name"]=="ABC" for x in lst["clients"]))
check("member cannot see billing", call(cc,"GET","/api/billing")[0]==403)
check("member cannot checkout", call(cc,"POST","/api/billing/checkout",{"product":"closechase","plan":"solo"})[0]==403)
check("member cannot invite", call(cc,"POST","/api/team",{"email":"z@x.com"})[0]==403)
ccid=call(cc,"GET","/api/auth/me")[1]["user"]["id"]
check("owner removes member", call(a,"DELETE",f"/api/team/{ccid}")[0]==200)
_,lst=call(cc,"GET","/api/closechase/clients"); check("removed member loses access", not any(x["name"]=="ABC" for x in lst["clients"]))
# ---- security: password reset + login limit
call(Client(),"POST","/api/auth/reset-request",{"email":f"b{t}@x.com"})
rt=re.search(r"/reset\?token=(\S+)", [x for x in mails() if x["to"]==[f"b{t}@x.com"]][-1]["text"]).group(1)
check("reset password", call(Client(),"POST","/api/auth/reset",{"token":rt,"password":"new-password-456"})[0]==200)
check("reset link single use", call(Client(),"POST","/api/auth/reset",{"token":rt,"password":"other-password-789"})[0]==400)
check("old session signed out", call(b,"GET","/api/auth/me")[0]==401)
check("login with new password", call(Client(),"POST","/api/auth/login",{"email":f"b{t}@x.com","password":"new-password-456"})[0]==200)
check("unknown email reset same answer", call(Client(),"POST","/api/auth/reset-request",{"email":"nobody@x.com"})[0]==200)
codes=[call(Client(),"POST","/api/auth/login",{"email":f"a{t}@x.com","password":"wrong-pass-000"})[0] for _ in range(11)]
check("login rate limited", codes[-1]==429 and codes[0]==401, codes)
# ---- data deletion
call(a,"PATCH",f"/api/closechase/clients/{cid}",{"archived":True})
check("non-archived delete blocked", call(a,"DELETE",f"/api/closechase/clients/{c2['id']}")[0]==409)
check("delete archived client", call(a,"DELETE",f"/api/closechase/clients/{cid}")[0]==200)
r=subprocess.run(["npx","wrangler","d1","execute","DB","--local","--persist-to",".wrangler/state","--json","--command",f"SELECT COUNT(*) AS n FROM cc_files WHERE cycle_id='{yid}'"],capture_output=True,text=True)
check("file rows gone", '"n": 0' in r.stdout, r.stdout[-200:])
check("deleted file not downloadable", call(a,"GET",f"/api/closechase/files/{fid}",raw=True)[0]==404)
print("FAILS",fails); sys.exit(1 if fails else 0)
