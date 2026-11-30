CREATE TABLE IF NOT EXISTS funnel_handovers (
  id serial PRIMARY KEY,
  sender_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_funnel_id integer NOT NULL REFERENCES funnels(id) ON DELETE CASCADE,
  recipient_email text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  recipient_id integer REFERENCES users(id) ON DELETE SET NULL,
  result_funnel_id integer REFERENCES funnels(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  responded_at timestamp,
  expires_at timestamp NOT NULL
);
CREATE INDEX IF NOT EXISTS funnel_handovers_sender_idx ON funnel_handovers(sender_id);
CREATE INDEX IF NOT EXISTS funnel_handovers_recipient_idx ON funnel_handovers(recipient_email, status);
CREATE UNIQUE INDEX IF NOT EXISTS funnel_handovers_open_idx ON funnel_handovers(source_funnel_id, recipient_email) WHERE status IN ('pending', 'accepting');
