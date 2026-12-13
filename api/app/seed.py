"""First-run data: departments, the MD profile and (optionally) demo people and tasks."""
import os

from .core import auth_internal, pool

DEPARTMENTS = [("Analyst", "Business and data analysis"), ("IT", "Systems, apps and infrastructure"),
               ("HR", "People and hiring"), ("Economics", "Economic research and forecasting")]


def seed(demo: bool):
    with pool.connection() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(727275)")
        if not conn.execute("SELECT 1 FROM departments LIMIT 1").fetchone():
            for name, desc in DEPARTMENTS:
                conn.execute("INSERT INTO departments (name, description) VALUES (%s,%s)", (name, desc))
        email = os.environ.get("MD_EMAIL", "").strip().lower()
        md = conn.execute('SELECT id FROM "user" WHERE email=%s', (email,)).fetchone()
        if md:
            conn.execute("INSERT INTO profiles (user_id, role, job_title) VALUES (%s,'md','Managing Director') "
                         "ON CONFLICT (user_id) DO NOTHING", (md["id"],))
        if demo and not conn.execute("SELECT 1 FROM profiles WHERE role<>'md' LIMIT 1").fetchone():
            seed_demo(conn, md["id"] if md else None)


def seed_demo(conn, md_id):
    password = os.environ.get("DEMO_PASSWORD", "")
    if len(password) < 8:
        raise RuntimeError("Set DEMO_PASSWORD (8+ characters) to use SEED_DEMO=true")
    depts = {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM departments").fetchall()}
    people = [
        ("Priya Nair", "priya", "IT", "manager"), ("Daniel Okoye", "daniel", "IT", "employee"),
        ("Asha Kumar", "asha", "IT", "employee"), ("Rahul Mehta", "rahul", "Analyst", "manager"),
        ("Sara Thomas", "sara", "Analyst", "employee"), ("Neha Rao", "neha", "HR", "manager"),
        ("Arjun Das", "arjun", "HR", "employee"), ("Vikram Shah", "vikram", "Economics", "manager"),
        ("Meera Iyer", "meera", "Economics", "employee"),
    ]
    ids = {}
    for name, key, dept, role in people:
        if dept not in depts:
            continue
        ids[key] = auth_internal("POST", "/users", {"email": f"{key}@demo.local", "name": name,
                                                    "password": password})["id"]
        conn.execute("INSERT INTO profiles (user_id, role, department_id, job_title) VALUES (%s,%s,%s,%s) "
                     "ON CONFLICT (user_id) DO NOTHING",
                     (ids[key], role, depts[dept], "Team Manager" if role == "manager" else f"{dept} Specialist"))
    items = [
        ("Migrate file server to new datacenter", "daniel", "high", "in_progress", 5),
        ("Update DNS records after VM cutover", "daniel", "medium", "not_started", 9),
        ("Fix nightly backup job", "asha", "high", "on_hold", -2),
        ("Rotate VPN certificates", "asha", "low", "finished", -6),
        ("Quarterly sales variance report", "sara", "high", "in_progress", 3),
        ("Clean up customer dataset", "sara", "low", "not_started", 14),
        ("Onboarding checklist for new hires", "arjun", "medium", "in_progress", 7),
        ("Inflation impact forecast", "meera", "medium", "not_started", 12),
    ]
    dept_of = {key: depts.get(d) for _, key, d, _ in people}
    for title, who, priority, status, days in items:
        if who not in ids:
            continue
        task_id = conn.execute(
            "INSERT INTO tasks (title, description, department_id, assignee_id, created_by, priority, status, due_date) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s, current_date + %s) RETURNING id",
            (title, "Demo task. Add notes, start work or request approval.", dept_of[who], ids[who], md_id,
             priority, status, days)).fetchone()["id"]
        conn.execute("INSERT INTO task_events (task_id, actor_id, body) VALUES (%s,%s,'Created the task')",
                     (task_id, md_id))
