-- Existing evaluations remain unassigned until a project is selected for new calls.
ALTER TABLE quality_calls ADD COLUMN project_id TEXT CHECK (project_id IS NULL OR project_id IN ('himma','icon7','saraya'));
CREATE INDEX IF NOT EXISTS quality_calls_project_date ON quality_calls(project_id,call_date);
