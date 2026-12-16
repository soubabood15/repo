CREATE INDEX IF NOT EXISTS quality_calls_monthly_scores
ON quality_calls(lower(trim(agent_username)), substr(COALESCE(NULLIF(call_date,''),created_at),1,7))
WHERE status='evaluated' AND score BETWEEN 0 AND 100;

CREATE VIEW ebook_monthly_quality AS
SELECT lower(trim(agent_username)) AS username,
       substr(COALESCE(NULLIF(call_date,''),created_at),1,7) AS month,
       AVG(score) AS score, COUNT(*) AS review_count
FROM quality_calls
WHERE status='evaluated' AND score BETWEEN 0 AND 100
GROUP BY lower(trim(agent_username)), substr(COALESCE(NULLIF(call_date,''),created_at),1,7);

CREATE TRIGGER ebook_monthly_kpi_quality_insert AFTER INSERT ON agent_kpi_monthly
WHEN json_extract(NEW.details,'$.manual_entry')=1
BEGIN
  UPDATE agent_kpi_monthly SET details=details WHERE username=NEW.username AND period_start=NEW.period_start;
END;

CREATE TRIGGER ebook_monthly_kpi_quality_update AFTER UPDATE OF details ON agent_kpi_monthly
WHEN json_extract(NEW.details,'$.manual_entry')=1
BEGIN
  UPDATE agent_kpi_monthly SET (quality_score,kpi_score)=(
    SELECT q.score, (
      NEW.productivity_score*35 + (NEW.handling_score+NEW.response_score+NEW.answer_rate_score)*10 + COALESCE(q.score,0)*35
    ) / (65 + CASE WHEN q.score IS NULL THEN 0 ELSE 35 END)
    FROM (SELECT 1) AS base LEFT JOIN ebook_monthly_quality q
    ON q.username=lower(trim(NEW.username)) AND q.month=substr(NEW.period_start,1,7)
  ) WHERE username=NEW.username AND period_start=NEW.period_start;
END;

CREATE TRIGGER ebook_monthly_kpi_call_insert AFTER INSERT ON quality_calls
WHEN NEW.status='evaluated' AND NEW.score BETWEEN 0 AND 100
BEGIN
  UPDATE agent_kpi_monthly SET details=details
  WHERE lower(trim(username))=lower(trim(NEW.agent_username))
    AND period_start=substr(COALESCE(NULLIF(NEW.call_date,''),NEW.created_at),1,7)||'-01'
    AND json_extract(details,'$.manual_entry')=1;
END;

CREATE TRIGGER ebook_monthly_kpi_call_delete AFTER DELETE ON quality_calls
WHEN OLD.status='evaluated' AND OLD.score BETWEEN 0 AND 100
BEGIN
  UPDATE agent_kpi_monthly SET details=details
  WHERE lower(trim(username))=lower(trim(OLD.agent_username))
    AND period_start=substr(COALESCE(NULLIF(OLD.call_date,''),OLD.created_at),1,7)||'-01'
    AND json_extract(details,'$.manual_entry')=1;
END;

CREATE TRIGGER ebook_monthly_kpi_call_update AFTER UPDATE OF agent_username,call_date,created_at,status,score ON quality_calls
WHEN (OLD.status='evaluated' AND OLD.score BETWEEN 0 AND 100) OR (NEW.status='evaluated' AND NEW.score BETWEEN 0 AND 100)
BEGIN
  UPDATE agent_kpi_monthly SET details=details
  WHERE json_extract(details,'$.manual_entry')=1 AND (
    (lower(trim(username))=lower(trim(OLD.agent_username)) AND period_start=substr(COALESCE(NULLIF(OLD.call_date,''),OLD.created_at),1,7)||'-01')
    OR (lower(trim(username))=lower(trim(NEW.agent_username)) AND period_start=substr(COALESCE(NULLIF(NEW.call_date,''),NEW.created_at),1,7)||'-01')
  );
END;
