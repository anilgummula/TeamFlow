"""Profiles, team members, departments and notifications."""
import io
import re
from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from psycopg.errors import ForeignKeyViolation, UniqueViolation
from pydantic import Field, field_validator

from .core import Conn, Me, User, auth_internal, require_lead, require_md
from .tasks import Model, cancel_pending

router = APIRouter(prefix="/api")

Role = Literal["md", "manager", "employee"]
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PERSON_SELECT = (
    'SELECT u.id, u.name, u.email, p.role, p.department_id, d.name AS department_name, p.active, '
    "p.job_title, p.phone, p.address, p.linkedin, p.instagram, p.avatar_version "
    'FROM "user" u JOIN profiles p ON p.user_id=u.id LEFT JOIN departments d ON d.id=p.department_id '
)


class ProfileIn(Model):
    name: str = Field(min_length=1, max_length=80)
    phone: str = Field("", max_length=25, pattern=r"^[0-9+()\-\s]*$")
    address: str = Field("", max_length=300)
    linkedin: str = Field("", max_length=200)
    instagram: str = Field("", max_length=200)

    @field_validator("linkedin", "instagram")
    @classmethod
    def social(cls, value: str, info):
        if not value:
            return ""
        domain = f"{info.field_name}.com"
        if "/" not in value and domain not in value:
            handle = value.lstrip("@")
            if not re.fullmatch(r"[A-Za-z0-9._\-]+", handle):
                raise ValueError(f"Enter a {info.field_name} link or username")
            path = "in/" if info.field_name == "linkedin" else ""
            return f"https://www.{domain}/{path}{handle}"
        url = value if value.startswith(("http://", "https://")) else f"https://{value}"
        parsed = urlparse(url)
        if (parsed.hostname or "") not in (domain, f"www.{domain}"):
            raise ValueError(f"Enter a {domain} link")
        return url


class UserIn(Model):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(max_length=200)
    password: str = Field(min_length=8, max_length=128)
    role: Role = "employee"
    department_id: int | None = None
    job_title: str = Field("", max_length=80)


class UserPatch(Model):
    name: str = Field(min_length=1, max_length=80)
    role: Role
    department_id: int | None = None
    job_title: str = Field("", max_length=80)
    active: bool = True


class PasswordIn(Model):
    password: str = Field(min_length=8, max_length=128)


class DepartmentIn(Model):
    name: str = Field(min_length=1, max_length=60)
    description: str = Field("", max_length=200)


@router.get("/me")
def me(user: User = Me, conn=Conn):
    return conn.execute(PERSON_SELECT + "WHERE u.id=%s", (user.id,)).fetchone()


@router.put("/me")
def update_me(body: ProfileIn, user: User = Me, conn=Conn):
    conn.execute('UPDATE "user" SET name=%s, "updatedAt"=now() WHERE id=%s', (body.name, user.id))
    conn.execute("UPDATE profiles SET phone=%s, address=%s, linkedin=%s, instagram=%s WHERE user_id=%s",
                 (body.phone, body.address, body.linkedin, body.instagram, user.id))
    return {"ok": True}


@router.post("/me/avatar")
def upload_avatar(file: UploadFile, user: User = Me, conn=Conn):
    raw = file.file.read(5 * 1024 * 1024 + 1)
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(413, "Image must be 5 MB or smaller")
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP", "GIF"]) as img:
            # re-encoding strips metadata and anything that is not pixels
            square = ImageOps.fit(ImageOps.exif_transpose(img).convert("RGB"), (256, 256))
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(400, "Upload a JPG, PNG, WEBP or GIF image")
    out = io.BytesIO()
    square.save(out, "JPEG", quality=88)
    conn.execute("UPDATE profiles SET avatar=%s, avatar_version=avatar_version+1 WHERE user_id=%s",
                 (out.getvalue(), user.id))
    return {"ok": True}


@router.delete("/me/avatar")
def remove_avatar(user: User = Me, conn=Conn):
    conn.execute("UPDATE profiles SET avatar=NULL, avatar_version=0 WHERE user_id=%s", (user.id,))
    return {"ok": True}


@router.get("/users/{user_id}/avatar")
def avatar(user_id: str, user: User = Me, conn=Conn):
    row = conn.execute("SELECT avatar FROM profiles WHERE user_id=%s", (user_id,)).fetchone()
    if not row or row["avatar"] is None:
        raise HTTPException(404, "No picture")
    return Response(bytes(row["avatar"]), media_type="image/jpeg",
                    headers={"Cache-Control": "private, max-age=3600"})


@router.get("/directors")
def directors(user: User = Depends(require_lead), conn=Conn):
    """Top of the org chart. Managers get names and titles only, no contact details."""
    return conn.execute(
        'SELECT u.id, u.name, p.role, p.job_title, p.avatar_version FROM "user" u '
        "JOIN profiles p ON p.user_id=u.id WHERE p.role='md' AND p.active ORDER BY u.name").fetchall()


@router.get("/users")
def users(user: User = Depends(require_lead), conn=Conn):
    if user.is_md:
        return conn.execute(PERSON_SELECT + "ORDER BY p.active DESC, d.name NULLS FIRST, u.name").fetchall()
    return conn.execute(PERSON_SELECT + "WHERE p.department_id=%s AND p.active ORDER BY u.name",
                        (user.department_id,)).fetchall()


def check_placement(conn, role: str, department_id: int | None, user_id: str = "", active: bool = True):
    if role != "md":
        if not department_id or not conn.execute("SELECT 1 FROM departments WHERE id=%s",
                                                 (department_id,)).fetchone():
            raise HTTPException(400, "Choose a department")
    if role == "manager" and active and conn.execute(
            "SELECT 1 FROM profiles WHERE role='manager' AND active AND department_id=%s AND user_id<>%s",
            (department_id, user_id)).fetchone():
        raise HTTPException(409, "This department already has a manager")


@router.post("/users", status_code=201)
def create_user(body: UserIn, user: User = Depends(require_md), conn=Conn):
    email = body.email.lower()
    if not EMAIL.match(email):
        raise HTTPException(400, "Enter a valid email address")
    dept = None if body.role == "md" else body.department_id
    check_placement(conn, body.role, dept)
    if conn.execute('SELECT 1 FROM "user" WHERE email=%s', (email,)).fetchone():
        raise HTTPException(409, "A user with this email already exists")
    created = auth_internal("POST", "/users", {"email": email, "name": body.name, "password": body.password})
    if not created["created"]:
        raise HTTPException(409, "A user with this email already exists")
    try:
        conn.execute("INSERT INTO profiles (user_id, role, department_id, job_title) VALUES (%s,%s,%s,%s)",
                     (created["id"], body.role, dept, body.job_title))
        conn.commit()
    except Exception as exc:
        conn.rollback()
        auth_internal("DELETE", f"/users/{created['id']}")
        if isinstance(exc, UniqueViolation):
            raise HTTPException(409, "This department already has a manager")
        raise
    return {"id": created["id"]}


@router.put("/users/{user_id}")
def update_user(user_id: str, body: UserPatch, user: User = Depends(require_md), conn=Conn):
    old = conn.execute("SELECT * FROM profiles WHERE user_id=%s FOR UPDATE", (user_id,)).fetchone()
    if not old:
        raise HTTPException(404, "User not found")
    if user_id == user.id and (body.role != "md" or not body.active):
        raise HTTPException(400, "You cannot remove your own MD access")
    dept = None if body.role == "md" else body.department_id
    check_placement(conn, body.role, dept, user_id, body.active)
    conn.execute('UPDATE "user" SET name=%s, "updatedAt"=now() WHERE id=%s', (body.name, user_id))
    conn.execute("UPDATE profiles SET role=%s, department_id=%s, job_title=%s, active=%s WHERE user_id=%s",
                 (body.role, dept, body.job_title, body.active, user_id))
    moved = dept != old["department_id"] and body.role != "md"
    if moved or not body.active:
        # open work goes back to the department's unassigned pile
        rows = conn.execute(
            "UPDATE tasks SET assignee_id=NULL, updated_at=now() "
            "WHERE assignee_id=%s AND status<>'finished' RETURNING id", (user_id,)).fetchall()
        for row in rows:
            cancel_pending(conn, row["id"], user.id, "assignee left the team")
    if moved or not body.active or body.role != old["role"]:
        # requests waiting on this person could no longer be decided by them
        conn.execute("UPDATE approvals SET state='cancelled', response='approver changed role', decided_at=now() "
                     "WHERE state='pending' AND (approver_id=%s OR (requester_id=%s AND %s))",
                     (user_id, user_id, moved or not body.active))
    if not body.active:
        auth_internal("DELETE", f"/users/{user_id}/sessions")
    return {"ok": True}


@router.post("/users/{user_id}/password")
def reset_password(user_id: str, body: PasswordIn, user: User = Depends(require_md), conn=Conn):
    if not conn.execute("SELECT 1 FROM profiles WHERE user_id=%s", (user_id,)).fetchone():
        raise HTTPException(404, "User not found")
    auth_internal("POST", f"/users/{user_id}/password", {"password": body.password})
    return {"ok": True}


@router.get("/departments")
def departments(user: User = Me, conn=Conn):
    where, params = ("", []) if user.is_md else ("WHERE d.id=%s", [user.department_id])
    return conn.execute(
        "SELECT d.*, (SELECT u.name FROM profiles p JOIN \"user\" u ON u.id=p.user_id "
        "WHERE p.department_id=d.id AND p.role='manager' AND p.active) AS manager_name, "
        "(SELECT count(*) FROM profiles p WHERE p.department_id=d.id AND p.active) AS members "
        f"FROM departments d {where} ORDER BY d.id", params).fetchall()


@router.post("/departments", status_code=201)
def add_department(body: DepartmentIn, user: User = Depends(require_md), conn=Conn):
    try:
        return conn.execute("INSERT INTO departments (name, description) VALUES (%s,%s) RETURNING id",
                            (body.name, body.description)).fetchone()
    except UniqueViolation:
        raise HTTPException(409, "A department with this name already exists")


@router.put("/departments/{dept_id}")
def edit_department(dept_id: int, body: DepartmentIn, user: User = Depends(require_md), conn=Conn):
    try:
        row = conn.execute("UPDATE departments SET name=%s, description=%s WHERE id=%s RETURNING id",
                           (body.name, body.description, dept_id)).fetchone()
    except UniqueViolation:
        raise HTTPException(409, "A department with this name already exists")
    if not row:
        raise HTTPException(404, "Department not found")
    return row


@router.delete("/departments/{dept_id}")
def delete_department(dept_id: int, user: User = Depends(require_md), conn=Conn):
    try:
        row = conn.execute("DELETE FROM departments WHERE id=%s RETURNING id", (dept_id,)).fetchone()
    except ForeignKeyViolation:
        raise HTTPException(409, "Move its people and tasks before deleting this department")
    if not row:
        raise HTTPException(404, "Department not found")
    return {"ok": True}


@router.get("/notifications")
def notifications(user: User = Me, conn=Conn):
    return {
        "items": conn.execute("SELECT * FROM notifications WHERE user_id=%s ORDER BY id DESC LIMIT 30",
                              (user.id,)).fetchall(),
        "unread": conn.execute("SELECT count(*) AS n FROM notifications WHERE user_id=%s AND NOT read",
                               (user.id,)).fetchone()["n"],
    }


@router.post("/notifications/read")
def read_notifications(user: User = Me, conn=Conn):
    conn.execute("UPDATE notifications SET read=true WHERE user_id=%s AND NOT read", (user.id,))
    return {"ok": True}
