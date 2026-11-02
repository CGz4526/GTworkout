ALTER TABLE live_session ADD COLUMN archived boolean NOT NULL DEFAULT false;
ALTER TABLE live_exercise ADD COLUMN archived boolean NOT NULL DEFAULT false;
