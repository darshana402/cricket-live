CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
  id         SERIAL PRIMARY KEY,
  slug       TEXT UNIQUE,
  team_a     TEXT NOT NULL,
  team_b     TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('upcoming', 'live', 'finished')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A removed match is hidden everywhere. Its history is kept, so it can be brought back.
ALTER TABLE matches ADD COLUMN IF NOT EXISTS removed BOOLEAN NOT NULL DEFAULT false;

-- Existing databases may not have the slug column yet.
ALTER TABLE matches ADD COLUMN IF NOT EXISTS slug TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS matches_slug_key ON matches(slug) WHERE slug IS NOT NULL;

CREATE TABLE IF NOT EXISTS balls (
  id         SERIAL PRIMARY KEY,
  match_id   INT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq        INT NOT NULL,
  innings    INT NOT NULL,
  over_no    INT NOT NULL,
  ball_no    INT NOT NULL,
  batter     TEXT NOT NULL,
  bowler     TEXT NOT NULL,
  runs_bat   INT NOT NULL DEFAULT 0,
  extra_runs INT NOT NULL DEFAULT 0,
  extra_type TEXT CHECK (extra_type IN ('wide', 'noball', 'bye', 'legbye')),
  wicket     BOOLEAN NOT NULL DEFAULT false,
  player_out TEXT,
  commentary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, seq)
);

CREATE TABLE IF NOT EXISTS predictions (
  id       SERIAL PRIMARY KEY,
  match_id INT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id  INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  innings  INT NOT NULL,
  over_no  INT NOT NULL,
  bucket   TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  points   INT,
  UNIQUE (match_id, user_id, innings, over_no)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         SERIAL PRIMARY KEY,
  match_id   INT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A finished match starts again. seq keeps rising across restarts, so reconnecting clients miss nothing.
ALTER TABLE matches ADD COLUMN IF NOT EXISTS seq_base INT NOT NULL DEFAULT 0;

-- Balls and predictions of earlier games are kept here.
CREATE TABLE IF NOT EXISTS past_balls (
  LIKE balls,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
);
-- Read when a client reconnects after a restart.
CREATE INDEX IF NOT EXISTS past_balls_match_seq ON past_balls (match_id, seq);
CREATE TABLE IF NOT EXISTS past_predictions (
  LIKE predictions,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS past_chat_messages (
  LIKE chat_messages,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
);
