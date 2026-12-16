ALTER TABLE quality_chat_evaluations ADD COLUMN delay_minutes INTEGER
  CHECK (delay_minutes IS NULL OR (typeof(delay_minutes) = 'integer' AND delay_minutes >= 0));
