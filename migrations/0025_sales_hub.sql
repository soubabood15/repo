CREATE TABLE sh_members (
  user_id TEXT PRIMARY KEY REFERENCES auth_accounts(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','employee','client')),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);

CREATE TABLE sh_companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'JOD',
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  data TEXT NOT NULL CHECK(json_valid(data))
);

CREATE TABLE sh_assignments (
  user_id TEXT NOT NULL REFERENCES sh_members(user_id),
  company_id TEXT NOT NULL REFERENCES sh_companies(id),
  PRIMARY KEY(user_id, company_id)
);
CREATE INDEX sh_assignment_company ON sh_assignments(company_id,user_id);

CREATE TABLE sh_records (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('tickets','activities','tasks','intelligence','targets','reports')),
  company_id TEXT NOT NULL REFERENCES sh_companies(id),
  creator_id TEXT NOT NULL REFERENCES sh_members(user_id),
  creator_name TEXT NOT NULL,
  credited_id TEXT NOT NULL REFERENCES sh_members(user_id),
  owner_id TEXT NOT NULL REFERENCES sh_members(user_id),
  ticket_id TEXT REFERENCES sh_records(id),
  day TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT '',
  value REAL NOT NULL DEFAULT 0,
  duplicate_key TEXT,
  duplicate_keys TEXT CHECK(duplicate_keys IS NULL OR json_valid(duplicate_keys)),
  data TEXT NOT NULL CHECK(json_valid(data)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL REFERENCES sh_members(user_id),
  reason TEXT NOT NULL DEFAULT '',
  deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX sh_records_scope ON sh_records(kind,company_id,deleted,day,id);
CREATE INDEX sh_records_owner ON sh_records(owner_id,kind,deleted,day);
CREATE INDEX sh_records_ticket ON sh_records(ticket_id,created_at);
CREATE UNIQUE INDEX sh_lead_identity ON sh_records(company_id,duplicate_key)
  WHERE kind='tickets' AND deleted=0 AND duplicate_key IS NOT NULL;

CREATE TABLE sh_audit (
  seq INTEGER PRIMARY KEY,
  company_id TEXT REFERENCES sh_companies(id),
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES sh_members(user_id),
  at TEXT NOT NULL,
  reason TEXT NOT NULL,
  previous TEXT CHECK(previous IS NULL OR json_valid(previous)),
  current TEXT CHECK(current IS NULL OR json_valid(current))
);
CREATE INDEX sh_audit_entity ON sh_audit(entity_id,seq);

CREATE VIEW sh_snapshot AS
SELECT id, json_object('id',id,'kind',kind,'company_id',company_id,'creator_id',creator_id,
 'creator_name',creator_name,'credited_id',credited_id,'owner_id',owner_id,'ticket_id',ticket_id,
 'day',day,'stage',stage,'value',value,'data',json(data),'deleted',deleted,
 'created_at',created_at,'updated_at',updated_at,'updated_by',updated_by,'revision',revision) AS snapshot
FROM sh_records;

CREATE TRIGGER sh_record_create AFTER INSERT ON sh_records BEGIN
  INSERT INTO sh_audit(company_id,entity,entity_id,actor_id,at,reason,current)
  SELECT NEW.company_id,NEW.kind,NEW.id,NEW.updated_by,NEW.updated_at,NEW.reason,snapshot
  FROM sh_snapshot WHERE id=NEW.id;
END;

CREATE TRIGGER sh_record_change AFTER UPDATE ON sh_records
WHEN OLD.revision<>NEW.revision
BEGIN
  INSERT INTO sh_audit(company_id,entity,entity_id,actor_id,at,reason,previous,current)
  SELECT NEW.company_id,NEW.kind,NEW.id,NEW.updated_by,NEW.updated_at,NEW.reason,
    (SELECT current FROM sh_audit WHERE entity_id=OLD.id AND entity=OLD.kind ORDER BY seq DESC LIMIT 1),
    snapshot FROM sh_snapshot WHERE id=NEW.id;
END;

CREATE TRIGGER sh_preserve_creation BEFORE UPDATE ON sh_records
WHEN OLD.id<>NEW.id OR OLD.kind<>NEW.kind OR OLD.company_id<>NEW.company_id
 OR OLD.creator_id<>NEW.creator_id OR OLD.creator_name<>NEW.creator_name
 OR OLD.created_at<>NEW.created_at OR OLD.ticket_id IS NOT NEW.ticket_id
BEGIN
  SELECT RAISE(ABORT,'Sales Hub creation history is immutable');
END;

CREATE TRIGGER sh_preserve_records BEFORE DELETE ON sh_records BEGIN
  SELECT RAISE(ABORT,'Sales Hub records use soft deletion');
END;

CREATE TRIGGER sh_client_assignment BEFORE INSERT ON sh_assignments
WHEN (SELECT role FROM sh_members WHERE user_id=NEW.user_id)='client'
 AND EXISTS(SELECT 1 FROM sh_assignments WHERE user_id=NEW.user_id AND company_id<>NEW.company_id)
BEGIN
  SELECT RAISE(ABORT,'Client accounts are scoped to one company');
END;

CREATE TRIGGER sh_client_role BEFORE UPDATE OF role ON sh_members
WHEN NEW.role='client' AND (SELECT COUNT(*) FROM sh_assignments WHERE user_id=NEW.user_id)>1
BEGIN
  SELECT RAISE(ABORT,'Client accounts are scoped to one company');
END;

CREATE TRIGGER sh_record_insert_scope BEFORE INSERT ON sh_records
WHEN NOT EXISTS (
  SELECT 1 FROM sh_members m JOIN auth_accounts u ON u.id=m.user_id AND u.active=1
  WHERE m.user_id=NEW.updated_by AND m.active=1 AND (
    m.role='admin' OR (
      m.role='employee' AND NEW.kind IN ('tickets','activities','tasks','intelligence')
      AND NEW.creator_id=m.user_id AND NEW.owner_id=m.user_id AND NEW.credited_id=m.user_id
      AND EXISTS (SELECT 1 FROM sh_assignments a JOIN sh_companies c ON c.id=a.company_id AND c.active=1
        WHERE a.user_id=m.user_id AND a.company_id=NEW.company_id)
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'Sales Hub write access changed');
END;

CREATE TRIGGER sh_record_update_scope BEFORE UPDATE ON sh_records
WHEN OLD.revision<>NEW.revision AND NOT EXISTS (
  SELECT 1 FROM sh_members m JOIN auth_accounts u ON u.id=m.user_id AND u.active=1
  WHERE m.user_id=NEW.updated_by AND m.active=1 AND (
    m.role='admin' OR (
      m.role='employee' AND NEW.kind IN ('tickets','activities','tasks','intelligence')
      AND OLD.owner_id=m.user_id AND NEW.owner_id=OLD.owner_id AND NEW.credited_id=OLD.credited_id
      AND (NEW.deleted=OLD.deleted OR (OLD.deleted=0 AND NEW.deleted=1 AND OLD.creator_id=m.user_id))
      AND EXISTS (SELECT 1 FROM sh_assignments a JOIN sh_companies c ON c.id=a.company_id AND c.active=1
        WHERE a.user_id=m.user_id AND a.company_id=NEW.company_id)
    )
  )
)
BEGIN
  SELECT RAISE(ABORT,'Sales Hub write access changed');
END;
