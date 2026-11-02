CREATE TABLE rest_push_subscription (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES app_user(id), device_id uuid NOT NULL,
 session_identifier varchar(128) NOT NULL, endpoint text NOT NULL UNIQUE CHECK(length(endpoint)<=2048), p256dh text NOT NULL, auth text NOT NULL,
 enabled boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now(),
 last_test_at timestamptz, UNIQUE(user_id,device_id)
);
CREATE TABLE rest_push_reminder (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES app_user(id), session_id uuid NOT NULL,
 subscription_id uuid NOT NULL REFERENCES rest_push_subscription(id), version bigint NOT NULL CHECK(version>0),
 mutation_id uuid NOT NULL, request_end bigint NOT NULL, ends_at timestamptz NOT NULL,
 state varchar(16) NOT NULL CHECK(state IN ('PENDING','SENDING','SENT','CANCELLED','FAILED','EXPIRED')),
 lease_until timestamptz, attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(),
 last_error varchar(40), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(session_id,subscription_id),
 FOREIGN KEY(user_id,session_id) REFERENCES live_session(user_id,id)
);
CREATE INDEX rest_push_due ON rest_push_reminder(ends_at,next_attempt_at) WHERE state IN ('PENDING','SENDING');
