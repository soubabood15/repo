CREATE TABLE ebook_tasks (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('completed','handover','calls','checklist')),
  body TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  assignee_id TEXT,
  task_day TEXT NOT NULL,
  target INTEGER NOT NULL CHECK(target > 0),
  progress INTEGER NOT NULL DEFAULT 0 CHECK(progress >= 0 AND progress <= target),
  created_at INTEGER NOT NULL
);
CREATE INDEX ebook_tasks_day ON ebook_tasks(task_day, assignee_id, kind);
CREATE INDEX ebook_tasks_kind_created ON ebook_tasks(kind, created_at DESC);
