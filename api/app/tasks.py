"""Tasks, notes, checklists and stage approvals."""
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from .core import Conn, Me, User, get_task, log_event, notify, require_lead, task_scope

router = APIRouter(prefix="/api")

Priority = Literal["low", "medium", "high"]
Status = Literal["not_started", "in_progress", "on_hold", "finished"]
LABEL = {"not_started": "Not started", "in_progress": "In progress",
         "on_hold": "On hold", "finished": "Finished"}
# Moves an employee can ask for. "Not started -> In progress" needs no approval.
NEEDS_APPROVAL = {
    "not_started": [],
    "in_progress": ["on_hold", "finished"],
    "on_hold": ["in_progress", "finished"],
    "finished": ["in_progress"],
}


class Model(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class TaskIn(Model):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field("", max_length=5000)
    department_id: int | None = None
    assignee_id: str | None = None
    priority: Priority = "medium"
    due_date: date | None = None


class TaskPatch(Model):
    title: str | None = Field(None, min_length=1, max_length=200)
    description: str | None = Field(None, max_length=5000)
    assignee_id: str | None = None
    priority: Priority | None = None
    status: Status | None = None
    due_date: date | None = None


class NotesIn(BaseModel):
    # not stripped: the text is saved exactly as typed
    model_config = ConfigDict(extra="forbid")
    body: str = Field(max_length=20000)
    version: int


class ItemIn(Model):
    text: str = Field(min_length=1, max_length=300)
    after: int | None = None


class ItemPatch(Model):
    text: str | None = Field(None, min_length=1, max_length=300)
    done: bool | None = None
    move: Literal[-1, 1] | None = None


class ApprovalIn(Model):
    approver_id: str
    to_status: Status
    message: str = Field("", max_length=1000)


class Decision(Model):
    approve: bool
    response: str = Field("", max_length=1000)


TASK_SELECT = """
SELECT t.*, d.name AS department_name,
       a.name AS assignee_name, c.name AS creator_name,
       pa.avatar_version AS assignee_avatar,
       EXISTS(SELECT 1 FROM approvals x WHERE x.task_id = t.id AND x.state = 'pending') AS pending_approval,
       (SELECT count(*) FROM task_checklist k WHERE k.task_id = t.id) AS check_total,
       (SELECT count(*) FROM task_checklist k WHERE k.task_id = t.id AND k.done) AS check_done
FROM tasks t
JOIN departments d ON d.id = t.department_id
LEFT JOIN "user" a ON a.id = t.assignee_id
LEFT JOIN profiles pa ON pa.user_id = t.assignee_id
LEFT JOIN "user" c ON c.id = t.created_by
"""


def check_assignee(conn, user: User, assignee_id: str, department_id: int):
    row = conn.execute("SELECT role, department_id, active FROM profiles WHERE user_id = %s",
                       (assignee_id,)).fetchone()
    if not row or not row["active"] or row["department_id"] != department_id:
        raise HTTPException(400, "That person is not an active member of this department")
    if user.role == "manager" and row["role"] != "employee":
        raise HTTPException(400, "Managers can assign tasks to employees of their team only")


def cancel_pending(conn, task_id: int, actor_id: str, reason: str):
    rows = conn.execute(
        "UPDATE approvals SET state='cancelled', response=%s, decided_at=now() "
        "WHERE task_id=%s AND state='pending' RETURNING requester_id, approver_id", (reason, task_id)).fetchall()
    if rows:
        log_event(conn, task_id, actor_id, f"Pending approval cancelled: {reason}")


@router.get("/tasks")
def list_tasks(user: User = Me, conn=Conn):
    where, params = task_scope(user)
    return conn.execute(f"{TASK_SELECT} WHERE {where} ORDER BY t.created_at DESC, t.id DESC", params).fetchall()


@router.post("/tasks", status_code=201)
def create_task(body: TaskIn, user: User = Depends(require_lead), conn=Conn):
    dept = body.department_id if user.is_md else user.department_id
    if not user.is_md and body.department_id not in (None, user.department_id):
        raise HTTPException(403, "You can only create tasks for your own department")
    if dept is None or not conn.execute("SELECT 1 FROM departments WHERE id=%s", (dept,)).fetchone():
        raise HTTPException(400, "Choose a department")
    if body.assignee_id:
        check_assignee(conn, user, body.assignee_id, dept)
    task_id = conn.execute(
        "INSERT INTO tasks (title, description, department_id, assignee_id, created_by, priority, due_date) "
        "VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING id",
        (body.title, body.description, dept, body.assignee_id, user.id, body.priority, body.due_date),
    ).fetchone()["id"]
    log_event(conn, task_id, user.id, "Created the task")
    notify(conn, body.assignee_id, user.id, f"{user.name} assigned you: {body.title}", f"#/task/{task_id}")
    return {"id": task_id}


@router.get("/tasks/{task_id}")
def task_detail(task_id: int, user: User = Me, conn=Conn):
    get_task(conn, user, task_id)
    task = conn.execute(f"{TASK_SELECT} WHERE t.id = %s", (task_id,)).fetchone()
    task["checklist"] = checklist(conn, task_id)
    task["events"] = conn.execute(
        'SELECT e.id, e.body, e.created_at, e.actor_id, u.name AS actor, p.avatar_version AS actor_avatar '
        'FROM task_events e LEFT JOIN profiles p ON p.user_id = e.actor_id '
        'LEFT JOIN "user" u ON u.id = e.actor_id WHERE e.task_id=%s ORDER BY e.id DESC', (task_id,)).fetchall()
    task["approvals"] = conn.execute(
        'SELECT a.id, a.approver_id, a.from_status, a.to_status, a.message, a.state, a.response, a.created_at, '
        'r.name AS requester, ap.name AS approver FROM approvals a '
        'JOIN "user" r ON r.id = a.requester_id JOIN "user" ap ON ap.id = a.approver_id '
        "WHERE a.task_id=%s ORDER BY a.id DESC", (task_id,)).fetchall()
    return task


@router.patch("/tasks/{task_id}")
def update_task(task_id: int, body: TaskPatch, user: User = Depends(require_lead), conn=Conn):
    task = get_task(conn, user, task_id, lock=True)
    changes = body.model_dump(exclude_unset=True)
    for key in ("title", "description", "priority", "status"):
        if key in changes and changes[key] is None:
            raise HTTPException(400, f"{key} cannot be empty")
    changes = {k: v for k, v in changes.items() if v != task[k]}
    if not changes:
        return {"ok": True}
    if changes.get("assignee_id"):
        check_assignee(conn, user, changes["assignee_id"], task["department_id"])
    # column names come from the TaskPatch model, never from raw input
    sets = ", ".join(f"{k} = %s" for k in changes)
    conn.execute(f"UPDATE tasks SET {sets}, updated_at = now() WHERE id = %s", [*changes.values(), task_id])

    title = changes.get("title", task["title"])
    link = f"#/task/{task_id}"
    assignee = changes.get("assignee_id", task["assignee_id"])
    if "status" in changes:
        cancel_pending(conn, task_id, user.id, "stage was changed by a lead")
        log_event(conn, task_id, user.id, f"Moved to {LABEL[changes['status']]}")
    if "assignee_id" in changes:
        cancel_pending(conn, task_id, user.id, "task was reassigned")
        name = conn.execute('SELECT name FROM "user" WHERE id=%s', (assignee,)).fetchone() if assignee else None
        log_event(conn, task_id, user.id, f"Assigned to {name['name']}" if name else "Unassigned the task")
        notify(conn, assignee, user.id, f"{user.name} assigned you: {title}", link)
    other = [k.replace("_", " ") for k in changes if k not in ("status", "assignee_id")]
    if other:
        log_event(conn, task_id, user.id, "Updated " + ", ".join(other))
    if "assignee_id" not in changes:
        notify(conn, assignee, user.id, f"{user.name} updated: {title}", link)
    return {"ok": True}


@router.delete("/tasks/{task_id}")
def delete_task(task_id: int, user: User = Depends(require_lead), conn=Conn):
    get_task(conn, user, task_id, lock=True)
    conn.execute("DELETE FROM tasks WHERE id=%s", (task_id,))
    return {"ok": True}


@router.post("/tasks/{task_id}/start")
def start_task(task_id: int, user: User = Me, conn=Conn):
    task = get_task(conn, user, task_id, lock=True)
    if task["assignee_id"] != user.id:
        raise HTTPException(403, "Only the assignee can start this task")
    if task["status"] != "not_started":
        raise HTTPException(409, "This task has already been started")
    conn.execute("UPDATE tasks SET status='in_progress', updated_at=now() WHERE id=%s", (task_id,))
    log_event(conn, task_id, user.id, "Started working")
    notify(conn, task["created_by"], user.id, f"{user.name} started: {task['title']}", f"#/task/{task_id}")
    return {"ok": True}


@router.put("/tasks/{task_id}/notes")
def save_notes(task_id: int, body: NotesIn, user: User = Me, conn=Conn):
    task = get_task(conn, user, task_id, lock=True)
    if body.version != task["notes_version"]:
        raise HTTPException(409, "Someone else changed these notes")
    if body.body == task["notes"]:
        return {"version": task["notes_version"]}
    conn.execute("UPDATE tasks SET notes=%s, notes_version=notes_version+1, updated_at=now() WHERE id=%s",
                 (body.body, task_id))
    # autosave runs often: record and notify at most once every 10 minutes per person
    if not conn.execute("SELECT 1 FROM task_events WHERE task_id=%s AND actor_id=%s AND body='Updated the notes' "
                        "AND created_at > now() - interval '10 minutes'", (task_id, user.id)).fetchone():
        log_event(conn, task_id, user.id, "Updated the notes")
        target = task["assignee_id"] if task["assignee_id"] != user.id else task["created_by"]
        notify(conn, target, user.id, f"{user.name} updated the notes on: {task['title']}", f"#/task/{task_id}")
    return {"version": task["notes_version"] + 1}


def checklist(conn, task_id: int) -> list:
    return conn.execute("SELECT id, body, done FROM task_checklist WHERE task_id=%s ORDER BY position, id",
                        (task_id,)).fetchall()


def checklist_changed(conn, task_id: int, user: User, event: str | None):
    conn.execute("UPDATE tasks SET updated_at=now() WHERE id=%s", (task_id,))
    if event:
        log_event(conn, task_id, user.id, event)
    return checklist(conn, task_id)


def renumber(conn, ids: list[int]):
    for position, item_id in enumerate(ids):
        conn.execute("UPDATE task_checklist SET position=%s WHERE id=%s", (position, item_id))


@router.post("/tasks/{task_id}/checklist", status_code=201)
def add_item(task_id: int, body: ItemIn, user: User = Me, conn=Conn):
    get_task(conn, user, task_id, lock=True)
    ids = [r["id"] for r in checklist(conn, task_id)]
    if len(ids) >= 100:
        raise HTTPException(400, "A checklist can have up to 100 items")
    new = conn.execute("INSERT INTO task_checklist (task_id, body, position) VALUES (%s,%s,0) RETURNING id",
                       (task_id, body.text)).fetchone()["id"]
    ids.insert(ids.index(body.after) + 1 if body.after in ids else len(ids), new)
    renumber(conn, ids)
    return checklist_changed(conn, task_id, user, f"Added checklist item: {body.text}")


@router.patch("/tasks/{task_id}/checklist/{item_id}")
def edit_item(task_id: int, item_id: int, body: ItemPatch, user: User = Me, conn=Conn):
    get_task(conn, user, task_id, lock=True)
    items = checklist(conn, task_id)
    ids = [r["id"] for r in items]
    if item_id not in ids:
        raise HTTPException(404, "Checklist item not found")
    index = ids.index(item_id)
    item, event = items[index], None
    if body.text is not None and body.text != item["body"]:
        conn.execute("UPDATE task_checklist SET body=%s WHERE id=%s", (body.text, item_id))
        event = f"Edited checklist item: {body.text}"
    if body.done is not None and body.done != item["done"]:
        conn.execute("UPDATE task_checklist SET done=%s WHERE id=%s", (body.done, item_id))
        event = f"{'Checked' if body.done else 'Unchecked'}: {body.text or item['body']}"
    if body.move and 0 <= index + body.move < len(ids):
        ids[index], ids[index + body.move] = ids[index + body.move], ids[index]
        renumber(conn, ids)
    return checklist_changed(conn, task_id, user, event)


@router.delete("/tasks/{task_id}/checklist/{item_id}")
def delete_item(task_id: int, item_id: int, user: User = Me, conn=Conn):
    get_task(conn, user, task_id, lock=True)
    row = conn.execute("DELETE FROM task_checklist WHERE id=%s AND task_id=%s RETURNING body",
                       (item_id, task_id)).fetchone()
    if not row:
        raise HTTPException(404, "Checklist item not found")
    return checklist_changed(conn, task_id, user, f"Removed checklist item: {row['body']}")


# People who may approve: active members of the task's department, or the MD. Never yourself.
APPROVER_RULE = ("p.active AND u.id <> %s AND (p.department_id = %s OR p.role = 'md')")


@router.get("/tasks/{task_id}/approvers")
def approvers(task_id: int, q: str = "", user: User = Me, conn=Conn):
    task = get_task(conn, user, task_id)
    term = "%" + q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    return conn.execute(
        'SELECT u.id, u.name, u.email, p.role FROM "user" u JOIN profiles p ON p.user_id = u.id '
        f"WHERE {APPROVER_RULE} AND (u.email ILIKE %s OR u.name ILIKE %s) "
        "ORDER BY CASE p.role WHEN 'manager' THEN 0 WHEN 'md' THEN 1 ELSE 2 END, u.name LIMIT 10",
        (user.id, task["department_id"], term, term)).fetchall()


@router.post("/tasks/{task_id}/approvals", status_code=201)
def request_approval(task_id: int, body: ApprovalIn, user: User = Me, conn=Conn):
    task = get_task(conn, user, task_id, lock=True)
    if task["assignee_id"] != user.id:
        raise HTTPException(403, "Only the assignee can request approval")
    if body.to_status not in NEEDS_APPROVAL[task["status"]]:
        raise HTTPException(409, "That stage change is not available from the current stage")
    if not conn.execute(
        f'SELECT 1 FROM "user" u JOIN profiles p ON p.user_id=u.id WHERE u.id=%s AND {APPROVER_RULE}',
        (body.approver_id, user.id, task["department_id"])).fetchone():
        raise HTTPException(400, "Choose a valid approver")
    if conn.execute("SELECT 1 FROM approvals WHERE task_id=%s AND state='pending'", (task_id,)).fetchone():
        raise HTTPException(409, "An approval is already pending for this task")
    conn.execute(
        "INSERT INTO approvals (task_id, requester_id, approver_id, from_status, to_status, message) "
        "VALUES (%s,%s,%s,%s,%s,%s)",
        (task_id, user.id, body.approver_id, task["status"], body.to_status, body.message))
    log_event(conn, task_id, user.id, f"Requested approval to move to {LABEL[body.to_status]}")
    notify(conn, body.approver_id, user.id, f"{user.name} needs your approval: {task['title']}", "#/approvals")
    return {"ok": True}


@router.get("/approvals")
def my_approvals(user: User = Me, conn=Conn):
    """Requests I must decide, and requests I sent. Only a summary of the task is exposed."""
    base = ('SELECT a.*, t.title, t.priority, r.name AS requester, ap.name AS approver FROM approvals a '
            'JOIN tasks t ON t.id=a.task_id JOIN "user" r ON r.id=a.requester_id '
            'JOIN "user" ap ON ap.id=a.approver_id ')
    return {
        "incoming": conn.execute(base + "WHERE a.approver_id=%s ORDER BY (a.state='pending') DESC, a.id DESC LIMIT 100",
                                 (user.id,)).fetchall(),
        "sent": conn.execute(base + "WHERE a.requester_id=%s AND t.assignee_id=%s ORDER BY a.id DESC LIMIT 100",
                             (user.id, user.id)).fetchall(),
    }


@router.post("/approvals/{approval_id}/decision")
def decide(approval_id: int, body: Decision, user: User = Me, conn=Conn):
    found = conn.execute("SELECT task_id FROM approvals WHERE id=%s AND (approver_id=%s OR %s)",
                         (approval_id, user.id, user.is_md)).fetchone()
    if not found:
        raise HTTPException(404, "Approval request not found")
    # lock order is always task first, then approval
    task = conn.execute("SELECT * FROM tasks WHERE id=%s FOR UPDATE", (found["task_id"],)).fetchone()
    a = conn.execute("SELECT * FROM approvals WHERE id=%s FOR UPDATE", (approval_id,)).fetchone()
    if not task or not a or a["state"] != "pending":
        raise HTTPException(409, "This request is no longer pending")
    if a["requester_id"] == user.id:
        raise HTTPException(403, "You cannot approve your own request")
    if not user.is_md and task["department_id"] != user.department_id:
        raise HTTPException(403, "You are no longer in this task's department")
    state = "approved" if body.approve else "rejected"
    conn.execute("UPDATE approvals SET state=%s, response=%s, decided_at=now() WHERE id=%s",
                 (state, body.response, approval_id))
    if body.approve:
        conn.execute("UPDATE tasks SET status=%s, updated_at=now() WHERE id=%s", (a["to_status"], task["id"]))
    log_event(conn, task["id"], user.id,
              f"{state.title()} the move to {LABEL[a['to_status']]}" + (f": {body.response}" if body.response else ""))
    notify(conn, a["requester_id"], user.id,
           f"{user.name} {state} your request on: {task['title']}", f"#/task/{task['id']}")
    return {"ok": True}
