# TeamFlow: employee task tracking

## Run it (Docker)
    python make_env.py --demo      # drop --demo for an empty, production setup
    docker compose up -d --build
Open http://localhost:3003 and sign in with the MD login that `make_env.py` printed.
No Python on the host? Create `.env` by hand with the keys used in `docker-compose.yml`
(use long random values for the three secrets).

## Ports
| Port | Service | Reachable from |
|------|---------|----------------|
| 3003 | Web app (nginx) | your network |
| 9000 | Python API (FastAPI) | this machine only |
| 9090 | Login service (Better Auth) | this machine only |
| 6060 | PostgreSQL | this machine only |

## Why there is a small Node service
Better Auth is a JavaScript library and cannot run inside Python. `auth/server.mjs` runs it;
the Python API asks it who is signed in. All business rules are in Python.

## Who can do what
| | Employee | Manager | MD |
|---|---|---|---|
| See tasks | own only | own department | all |
| Create / assign / edit / delete tasks | no | own department (assigns to employees) | all |
| Start a task, request approval | own tasks | if assigned | if assigned |
| Add people, departments, reset passwords | no | no | yes |

## Stage approvals
- *Not started → In progress*: the assignee just presses **Start working**.
- Every later move (on hold, finished, resume, reopen) needs approval. The assignee searches by
  email or name and picks an approver: a member of the same department (manager or teammate) or the MD.
  A teammate approver sees only the request summary, not the task.
- To allow only managers and the MD to approve, change `APPROVER_RULE` in `api/app/tasks.py` to
  `"p.active AND u.id <> %s AND ((p.department_id = %s AND p.role = 'manager') OR p.role = 'md')"`.
- Managers and the MD can also change a stage directly.

## Opening from a phone or another machine
Set `APP_URL=http://YOUR-SERVER-IP:3003` in `.env`, then `docker compose up -d`.
For anything beyond a trusted LAN, put HTTPS in front of port 3003 and set `APP_URL` to the https address.
Behind such a proxy, login rate limiting sees the proxy's address, so limit by client IP at the proxy.

## Notes
- There is no public sign-up and no email "forgot password": the MD creates accounts and resets passwords.
- `MD_PASSWORD` is only used to create the account the first time. Change it in Settings → Security.
- Backup: `docker compose exec db pg_dump -p 6060 -U teamflow teamflow > backup.sql`
- Stop: `docker compose down` (data is kept). `docker compose down -v` erases it.

## Tests
With the stack running and freshly seeded with `--demo`:

    pip install httpx pytest
    python -m pytest tests -q
The tests create and change data, so do not run them against a real installation.
