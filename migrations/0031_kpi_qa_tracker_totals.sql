-- The QA Tracker averages the evaluated calls for each day, then gives
-- each evaluated day equal weight in the monthly score out of 100.
DROP VIEW ebook_monthly_quality;
CREATE VIEW ebook_monthly_quality AS
WITH evaluated_calls AS (
  SELECT lower(trim(agent_username)) AS username,
         substr(COALESCE(call_date,created_at),1,10) AS day,
         score
  FROM quality_calls
  WHERE status='evaluated' AND score BETWEEN 0 AND 100
),
daily_tracker AS (
  SELECT username, day, ROUND(AVG(score),2) AS daily_score
  FROM evaluated_calls
  WHERE day=date(day,'+0 days')
  GROUP BY username, day
)
SELECT username, substr(day,1,7) AS month,
       ROUND(AVG(daily_score),2) AS score,
       COUNT(*) AS evaluated_days
FROM daily_tracker
GROUP BY username, substr(day,1,7);

UPDATE agent_kpi_monthly
SET details=details
WHERE json_extract(details,'$.manual_entry')=1;
