-- Kundenbereiche als Anfrage-System: Bezeichnung der Einträge sowie
-- Benachrichtigung und Wochenbericht je Mitglied. Bestehende Bereiche wurden
-- für Bewerbungen gebaut und behalten diese Bezeichnung.
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS entry_kind text;
UPDATE workspaces SET entry_kind = 'applications' WHERE entry_kind IS NULL;
ALTER TABLE workspaces ALTER COLUMN entry_kind SET DEFAULT 'inquiries';
ALTER TABLE workspaces ALTER COLUMN entry_kind SET NOT NULL;
ALTER TABLE workspaces DROP CONSTRAINT IF EXISTS workspaces_entry_kind_check;
ALTER TABLE workspaces ADD CONSTRAINT workspaces_entry_kind_check CHECK (entry_kind IN ('inquiries', 'applications'));
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS owner_weekly_report boolean NOT NULL DEFAULT true;
ALTER TABLE workspace_members ADD COLUMN IF NOT EXISTS notify_new_leads boolean NOT NULL DEFAULT true;
ALTER TABLE workspace_members ADD COLUMN IF NOT EXISTS weekly_report boolean NOT NULL DEFAULT true;
-- Antworten auf automatische Mails dürfen an einen Kundenzugang gehen statt an den Betreiber.
ALTER TABLE recruiting_mail_rules ADD COLUMN IF NOT EXISTS reply_to_user_id integer REFERENCES users(id) ON DELETE SET NULL;
