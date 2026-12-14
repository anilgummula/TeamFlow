CREATE TABLE IF NOT EXISTS departments (
  id serial PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS departments_name ON departments (lower(name));

CREATE TABLE IF NOT EXISTS profiles (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('md','manager','employee')),
  department_id int REFERENCES departments(id),
  active boolean NOT NULL DEFAULT true,
  job_title text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  linkedin text NOT NULL DEFAULT '',
  instagram text NOT NULL DEFAULT '',
  avatar bytea,
  avatar_version int NOT NULL DEFAULT 0,
  CHECK (role = 'md' OR department_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_manager_per_department
  ON profiles (department_id) WHERE role = 'manager' AND active;

CREATE TABLE IF NOT EXISTS tasks (
  id serial PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  department_id int NOT NULL REFERENCES departments(id),
  assignee_id text REFERENCES "user"(id) ON DELETE SET NULL,
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  status text NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started','in_progress','on_hold','finished')),
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS notes_version int NOT NULL DEFAULT 0;

-- Upgrade: fold the old chat-style notes into the single notes document. The old rows are kept.
DO $$ BEGIN
  IF to_regclass('task_notes') IS NOT NULL THEN
    UPDATE tasks t SET notes = n.body FROM (
      SELECT x.task_id, string_agg(x.body || E'\n— ' || coalesce(u.name, 'Former user') || ', ' ||
             to_char(x.created_at, 'DD Mon YYYY'), E'\n\n' ORDER BY x.id) AS body
      FROM task_notes x LEFT JOIN "user" u ON u.id = x.author_id GROUP BY x.task_id) n
    WHERE t.id = n.task_id AND t.notes = '';
    ALTER TABLE task_notes RENAME TO task_notes_old;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS task_checklist (
  id serial PRIMARY KEY,
  task_id int NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  body text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  position int NOT NULL
);
CREATE INDEX IF NOT EXISTS task_checklist_task ON task_checklist (task_id, position);

CREATE TABLE IF NOT EXISTS task_events (
  id serial PRIMARY KEY,
  task_id int NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  actor_id text REFERENCES "user"(id) ON DELETE SET NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS approvals (
  id serial PRIMARY KEY,
  task_id int NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  requester_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  approver_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  from_status text NOT NULL,
  to_status text NOT NULL,
  message text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending','approved','rejected','cancelled')),
  response text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_approval ON approvals (task_id) WHERE state = 'pending';

CREATE TABLE IF NOT EXISTS notifications (
  id serial PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  body text NOT NULL,
  link text NOT NULL DEFAULT '',
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, id DESC);
