CREATE TABLE feed_post (
    id uuid PRIMARY KEY,
    author_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    kind varchar(16) NOT NULL,
    session_id uuid UNIQUE,
    content text,
    workout_snapshot jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    deleted boolean NOT NULL DEFAULT false
);
CREATE INDEX idx_feed_post_active_created ON feed_post (created_at DESC, id DESC) WHERE NOT deleted;

CREATE TABLE feed_media (
    id uuid PRIMARY KEY,
    post_id uuid REFERENCES feed_post(id) ON DELETE CASCADE,
    uploader_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    content_type varchar(32) NOT NULL,
    data bytea NOT NULL,
    position int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_feed_media_post ON feed_media (post_id, position) WHERE post_id IS NOT NULL;

CREATE TABLE feed_comment (
    id uuid PRIMARY KEY,
    post_id uuid NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
    author_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    content text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_feed_comment_post ON feed_comment (post_id, created_at ASC);

CREATE TABLE feed_reaction (
    post_id uuid NOT NULL REFERENCES feed_post(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    emoji varchar(16) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (post_id, user_id, emoji)
);

CREATE TABLE couple_daily_mood (
    local_date date NOT NULL,
    user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    mood_emoji varchar(16) NOT NULL,
    mood_text varchar(60),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (local_date, user_id)
);

CREATE TABLE feed_read_state (
    user_id uuid PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
    last_seen_at timestamptz NOT NULL DEFAULT to_timestamp(0)
);
