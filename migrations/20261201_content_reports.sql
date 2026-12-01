CREATE TABLE IF NOT EXISTS content_reports (
  id serial PRIMARY KEY,
  reference text NOT NULL,
  reported_url text NOT NULL,
  funnel_id integer REFERENCES funnels(id) ON DELETE SET NULL,
  category text NOT NULL,
  explanation text NOT NULL,
  reporter_name text,
  reporter_email text,
  status text NOT NULL DEFAULT 'received',
  decision_note text,
  decided_at timestamp,
  owner_notified_at timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS content_reports_reference_idx ON content_reports(reference);
CREATE INDEX IF NOT EXISTS content_reports_status_idx ON content_reports(status, created_at);
CREATE INDEX IF NOT EXISTS content_reports_funnel_idx ON content_reports(funnel_id);
ALTER TABLE funnels ADD COLUMN IF NOT EXISTS moderation_blocked_at timestamp;
