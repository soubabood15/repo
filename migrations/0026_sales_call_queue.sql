ALTER TABLE sh_members ADD COLUMN data_entry INTEGER NOT NULL DEFAULT 0 CHECK(data_entry IN (0,1));

CREATE TABLE sh_call_queue (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES sh_companies(id),
  phone TEXT NOT NULL,
  prospect TEXT NOT NULL,
  location TEXT NOT NULL,
  category TEXT NOT NULL,
  added_by TEXT NOT NULL REFERENCES sh_members(user_id),
  added_at TEXT NOT NULL,
  taken_by TEXT REFERENCES sh_members(user_id),
  taken_at TEXT,
  ticket_id TEXT REFERENCES sh_records(id),
  activity_id TEXT REFERENCES sh_records(id),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1))
);
CREATE UNIQUE INDEX sh_queue_company_phone ON sh_call_queue(company_id,phone) WHERE deleted=0;
CREATE INDEX sh_queue_pending ON sh_call_queue(company_id,deleted,ticket_id,added_at,id);
CREATE INDEX sh_queue_employee ON sh_call_queue(taken_by,taken_at);
