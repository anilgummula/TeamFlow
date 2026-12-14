"""End-to-end permission and workflow tests against a running, demo-seeded stack."""
import io
import os
import time
from pathlib import Path

import httpx
import pytest

BASE = os.environ.get("BASE_URL", "http://localhost:3003")
ENV = dict(line.split("=", 1) for line in (Path(__file__).parents[1] / ".env").read_text().splitlines() if "=" in line)
H = {"X-Requested-With": "teamflow", "Origin": BASE}


def login(email, password, expect=200):
    c = httpx.Client(base_url=BASE, headers=H, timeout=20)
    for _ in range(2):
        r = c.post("/api/auth/sign-in/email", json={"email": email, "password": password})
        if r.status_code != 429:
            break
        time.sleep(61)
    assert r.status_code == expect, r.text
    return c


@pytest.fixture(scope="session")
def who():
    demo = ENV["DEMO_PASSWORD"]
    users = {k: login(f"{k}@demo.local", demo) for k in ("priya", "daniel", "asha", "rahul", "sara")}
    users["md"] = login(ENV["MD_EMAIL"], ENV["MD_PASSWORD"])
    return users


def me(c):
    return c.get("/api/me").json()


def tasks(c):
    return c.get("/api/tasks").json()


def make_task(c, assignee, **extra):
    r = c.post("/api/tasks", json={"title": "Test task", "assignee_id": me(assignee)["id"], **extra})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_anonymous_and_signup_blocked():
    c = httpx.Client(base_url=BASE, headers=H)
    assert c.get("/api/tasks").status_code == 401
    r = c.post("/api/auth/sign-up/email", json={"email": "x@y.com", "password": "password123", "name": "x"})
    assert r.status_code >= 400
    assert c.post("/api/internal/users", json={}).status_code in (403, 404)
    login("daniel@demo.local", "wrong-password", expect=401)


def test_csrf_header_required(who):
    r = httpx.post(f"{BASE}/api/notifications/read", cookies=who["md"].cookies)
    assert r.status_code == 403


def test_visibility(who):
    assert {t["assignee_name"] for t in tasks(who["daniel"])} == {"Daniel Okoye"}
    assert {t["department_name"] for t in tasks(who["priya"])} == {"IT"}
    assert {t["department_name"] for t in tasks(who["md"])} >= {"IT", "Analyst", "HR", "Economics"}
    analyst_task = tasks(who["sara"])[0]["id"]
    for c in (who["daniel"], who["priya"]):
        assert c.get(f"/api/tasks/{analyst_task}").status_code == 404
        assert c.put(f"/api/tasks/{analyst_task}/notes", json={"body": "hi", "version": 0}).status_code == 404
        assert c.post(f"/api/tasks/{analyst_task}/checklist", json={"text": "hi"}).status_code == 404
        assert c.get(f"/api/tasks/{analyst_task}/approvers").status_code == 404
    assert who["priya"].patch(f"/api/tasks/{analyst_task}", json={"priority": "low"}).status_code == 404
    assert who["priya"].delete(f"/api/tasks/{analyst_task}").status_code == 404
    assert {u["department_name"] for u in who["priya"].get("/api/users").json()} == {"IT"}
    assert len(who["priya"].get("/api/departments").json()) == 1
    assert who["daniel"].get("/api/users").status_code == 403


def test_assignment_rules(who):
    sara, daniel = me(who["sara"]), me(who["daniel"])
    body = {"title": "x", "assignee_id": sara["id"]}
    assert who["priya"].post("/api/tasks", json=body).status_code == 400
    assert who["priya"].post("/api/tasks", json={"title": "x", "department_id": sara["department_id"]}).status_code == 403
    assert who["priya"].post("/api/tasks", json={"title": "x", "assignee_id": me(who["priya"])["id"]}).status_code == 400
    assert who["daniel"].post("/api/tasks", json={"title": "x"}).status_code == 403
    tid = make_task(who["priya"], who["daniel"])
    assert who["daniel"].patch(f"/api/tasks/{tid}", json={"priority": "low"}).status_code == 403
    assert who["asha"].get(f"/api/tasks/{tid}").status_code == 404
    assert any("assigned you" in n["body"] for n in who["daniel"].get("/api/notifications").json()["items"])
    assert who["md"].patch(f"/api/tasks/{tid}", json={"assignee_id": sara["id"]}).status_code == 400
    assert who["md"].delete(f"/api/tasks/{tid}").status_code == 200
    assert daniel["role"] == "employee"


def test_approval_flow(who):
    d, asha, priya, sara = who["daniel"], who["asha"], who["priya"], who["sara"]
    tid = make_task(priya, d, priority="high")
    url = f"/api/tasks/{tid}/approvals"
    priya_id = me(priya)["id"]
    assert d.post(url, json={"approver_id": priya_id, "to_status": "finished"}).status_code == 409
    assert asha.post(f"/api/tasks/{tid}/start").status_code == 404
    assert d.post(f"/api/tasks/{tid}/start").status_code == 200
    assert d.post(f"/api/tasks/{tid}/start").status_code == 409
    found = d.get(f"/api/tasks/{tid}/approvers", params={"q": "priya@"}).json()
    assert [p["email"] for p in found] == ["priya@demo.local"]
    assert d.get(f"/api/tasks/{tid}/approvers", params={"q": "rahul@"}).json() == []
    assert d.get(f"/api/tasks/{tid}/approvers", params={"q": "%"}).json() == []
    for bad in (me(d)["id"], me(sara)["id"]):
        assert d.post(url, json={"approver_id": bad, "to_status": "finished"}).status_code == 400
    assert d.post(url, json={"approver_id": priya_id, "to_status": "finished"}).status_code == 201
    assert d.post(url, json={"approver_id": priya_id, "to_status": "on_hold"}).status_code == 409
    aid = priya.get("/api/approvals").json()["incoming"][0]["id"]
    for c in (d, asha, who["rahul"]):
        assert c.post(f"/api/approvals/{aid}/decision", json={"approve": True}).status_code == 404
    assert priya.post(f"/api/approvals/{aid}/decision", json={"approve": True, "response": "ok"}).status_code == 200
    assert priya.post(f"/api/approvals/{aid}/decision", json={"approve": True}).status_code == 409
    detail = d.get(f"/api/tasks/{tid}").json()
    assert detail["status"] == "finished" and detail["approvals"][0]["state"] == "approved"


def test_teammate_approver_and_cancel(who):
    d, asha, priya = who["daniel"], who["asha"], who["priya"]
    tid = make_task(priya, d)
    d.post(f"/api/tasks/{tid}/start")
    r = d.post(f"/api/tasks/{tid}/approvals", json={"approver_id": me(asha)["id"], "to_status": "on_hold"})
    assert r.status_code == 201
    aid = asha.get("/api/approvals").json()["incoming"][0]["id"]
    assert asha.get(f"/api/tasks/{tid}").status_code == 404
    assert priya.patch(f"/api/tasks/{tid}", json={"status": "finished"}).status_code == 200
    assert asha.post(f"/api/approvals/{aid}/decision", json={"approve": True}).status_code == 409


def test_profile_and_avatar(who):
    from PIL import Image
    d = who["daniel"]
    ok = {"name": "Daniel Okoye", "phone": "+91 98765 43210", "address": "<b>x</b>",
          "linkedin": "daniel-o", "instagram": "@dan.o"}
    assert d.put("/api/me", json=ok).status_code == 200
    assert me(d)["linkedin"] == "https://www.linkedin.com/in/daniel-o"
    for bad in ({"linkedin": "javascript:alert(1)"}, {"instagram": "https://evil.com/x"}, {"role": "md"}):
        assert d.put("/api/me", json={**ok, **bad}).status_code == 422
    buf = io.BytesIO()
    Image.new("RGB", (900, 500), "teal").save(buf, "PNG")
    assert d.post("/api/me/avatar", files={"file": ("a.png", buf.getvalue(), "image/png")}).status_code == 200
    r = d.get(f"/api/users/{me(d)['id']}/avatar")
    assert r.headers["content-type"] == "image/jpeg"
    assert d.post("/api/me/avatar", files={"file": ("a.png", b"<svg/>", "image/png")}).status_code == 400
    assert d.delete("/api/me/avatar").status_code == 200


def test_user_admin(who):
    md, priya = who["md"], who["priya"]
    it = me(priya)["department_id"]
    hr = next(x["id"] for x in md.get("/api/departments").json() if x["name"] == "HR")
    new = {"name": "Temp Person", "email": f"temp{int(time.time())}@demo.local", "password": "temp-pass-123",
           "role": "employee", "department_id": it}
    assert priya.post("/api/users", json=new).status_code == 403
    assert md.post("/api/users", json={**new, "role": "manager"}).status_code == 409
    uid = md.post("/api/users", json=new).json()["id"]
    assert md.post("/api/users", json=new).status_code == 409
    temp = login(new["email"], new["password"])
    tid = make_task(priya, temp)
    patch = {"name": "Temp Person", "role": "employee", "department_id": hr, "active": True}
    assert md.put(f"/api/users/{uid}", json=patch).status_code == 200
    assert md.get(f"/api/tasks/{tid}").json()["assignee_id"] is None
    assert tasks(temp) == []
    assert md.post(f"/api/users/{uid}/password", json={"password": "another-pass-1"}).status_code == 200
    assert temp.get("/api/me").status_code == 401
    temp = login(new["email"], "another-pass-1")
    assert md.put(f"/api/users/{uid}", json={**patch, "active": False}).status_code == 200
    assert temp.get("/api/me").status_code == 401
    assert md.put(f"/api/users/{me(md)['id']}", json={**patch, "name": "MD"}).status_code == 400
    assert md.delete(f"/api/departments/{it}").status_code == 409
    dep = md.post("/api/departments", json={"name": f"Temp {int(time.time())}"}).json()["id"]
    assert md.delete(f"/api/departments/{dep}").status_code == 200
    md.delete(f"/api/tasks/{tid}")


def test_notes_and_checklist(who):
    d, priya = who["daniel"], who["priya"]
    tid = make_task(priya, d)
    url = f"/api/tasks/{tid}"
    assert d.put(url + "/notes", json={"body": "line one\n\n", "version": 0}).json() == {"version": 1}
    assert priya.put(url + "/notes", json={"body": "stale", "version": 0}).status_code == 409
    assert d.get(url).json()["notes"] == "line one\n\n"
    a = d.post(url + "/checklist", json={"text": "first"}).json()[0]["id"]
    d.post(url + "/checklist", json={"text": "third"})
    items = d.post(url + "/checklist", json={"text": "second", "after": a}).json()
    assert [i["body"] for i in items] == ["first", "second", "third"]
    items = d.patch(f"{url}/checklist/{a}", json={"done": True, "move": 1, "text": "1st"}).json()
    assert [(i["body"], i["done"]) for i in items][1] == ("1st", True)
    assert who["asha"].delete(f"{url}/checklist/{a}").status_code == 404
    assert len(d.delete(f"{url}/checklist/{a}").json()) == 2
    row = next(t for t in tasks(priya) if t["id"] == tid)
    assert (row["check_done"], row["check_total"]) == (0, 2)
    priya.delete(url)


def test_directors(who):
    assert [set(x) for x in who["priya"].get("/api/directors").json()] == [{"id", "name", "role", "job_title", "avatar_version"}]
    assert who["daniel"].get("/api/directors").status_code == 403
