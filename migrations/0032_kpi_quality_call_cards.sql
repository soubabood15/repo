-- Match the employee cards in Admin > Quality Calls. Each evaluated
-- call contributes equally to the employee's score for that month.
DROP VIEW ebook_monthly_quality;
CREATE VIEW ebook_monthly_quality AS
SELECT lower(trim(agent_username)) AS username,
       substr(COALESCE(NULLIF(call_date,''),created_at),1,7) AS month,
       ROUND(AVG(score),2) AS score,
       COUNT(*) AS review_count
FROM quality_calls
WHERE status='evaluated' AND score BETWEEN 0 AND 100
GROUP BY lower(trim(agent_username)), substr(COALESCE(NULLIF(call_date,''),created_at),1,7);

UPDATE agent_kpi_monthly
SET details=details
WHERE json_extract(details,'$.manual_entry')=1;
