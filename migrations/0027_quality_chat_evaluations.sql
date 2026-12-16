CREATE TABLE IF NOT EXISTS quality_chat_evaluations (
  id INTEGER PRIMARY KEY,
  ticket_number TEXT NOT NULL COLLATE NOCASE UNIQUE,
  opened_at TEXT NOT NULL,
  first_response_at TEXT CHECK (first_response_at IS NULL OR first_response_at >= opened_at),
  mistake TEXT NOT NULL DEFAULT '',
  mistake_type TEXT NOT NULL DEFAULT '',
  customer_suggestions TEXT NOT NULL DEFAULT '',
  contact_category TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  employee_username TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  evaluator_username TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS quality_chat_evaluations_opened
  ON quality_chat_evaluations(opened_at DESC, id DESC);
