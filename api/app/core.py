"""Configuration, database access, sessions and shared permission rules."""
import os
from dataclasses import dataclass

import httpx
from fastapi import Depends, HTTPException, Request
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

DATABASE_URL = os.environ["DATABASE_URL"]
AUTH_URL = os.environ.get("AUTH_URL", "http://auth:9090")
INTERNAL_SECRET = os.environ["INTERNAL_SECRET"]

pool = ConnectionPool(DATABASE_URL, kwargs={"row_factory": dict_row}, open=False, max_size=10)


def db():
    """One transaction per request: commits on success, rolls back on error."""
    with pool.connection() as conn:
        yield conn


Conn = Depends(db, scope="function")


@dataclass
class User:
    id: str
    name: str
    email: str
    role: str
    department_id: int | None

    @property
    def is_md(self) -> bool:
        return self.role == "md"

    @property
    def is_lead(self) -> bool:
        return self.role in ("md", "manager")


def current_user(request: Request, conn=Conn) -> User:
    cookie = request.headers.get("cookie")
    if not cookie:
        raise HTTPException(401, "Please sign in")
    try:
        res = httpx.get(f"{AUTH_URL}/api/auth/get-session", headers={"cookie": cookie}, timeout=5)
        res.raise_for_status()
        data = res.json()
    except (httpx.HTTPError, ValueError):
        raise HTTPException(503, "Login service is unavailable")
    if not data or not data.get("user"):
        raise HTTPException(401, "Please sign in")
    row = conn.execute(
        'SELECT u.id, u.name, u.email, p.role, p.department_id FROM "user" u '
        "JOIN profiles p ON p.user_id = u.id WHERE u.id = %s AND p.active",
        (data["user"]["id"],),
    ).fetchone()
    if not row:
        raise HTTPException(403, "Your account is not active")
    return User(**row)


Me = Depends(current_user)


def require_lead(user: User = Me) -> User:
    if not user.is_lead:
        raise HTTPException(403, "Managers only")
    return user


def require_md(user: User = Me) -> User:
    if not user.is_md:
        raise HTTPException(403, "Only the MD can do this")
    return user


def auth_internal(method: str, path: str, json: dict | None = None) -> dict:
    try:
        res = httpx.request(method, f"{AUTH_URL}/internal{path}", json=json,
                            headers={"x-internal-secret": INTERNAL_SECRET}, timeout=15)
        res.raise_for_status()
        return res.json()
    except httpx.HTTPError:
        raise HTTPException(502, "Login service could not complete the request")


def task_scope(user: User, alias: str = "t") -> tuple[str, list]:
    """SQL condition limiting which tasks a user may see. Used by every task query."""
    if user.is_md:
        return "TRUE", []
    if user.role == "manager":
        return f"{alias}.department_id = %s", [user.department_id]
    return f"{alias}.assignee_id = %s", [user.id]


def get_task(conn, user: User, task_id: int, lock: bool = False) -> dict:
    where, params = task_scope(user)
    row = conn.execute(
        f"SELECT t.* FROM tasks t WHERE t.id = %s AND {where}" + (" FOR UPDATE" if lock else ""),
        [task_id, *params],
    ).fetchone()
    if not row:
        # 404 (not 403) so other teams' task ids are not disclosed
        raise HTTPException(404, "Task not found")
    return row


def notify(conn, user_id: str | None, actor_id: str, body: str, link: str = ""):
    if user_id and user_id != actor_id:
        conn.execute("INSERT INTO notifications (user_id, body, link) VALUES (%s,%s,%s)",
                     (user_id, body, link))


def log_event(conn, task_id: int, actor_id: str, body: str):
    conn.execute("INSERT INTO task_events (task_id, actor_id, body) VALUES (%s,%s,%s)",
                 (task_id, actor_id, body))
