CREATE TABLE account_resource (
 user_id uuid NOT NULL REFERENCES app_user(id),
 kind varchar(16) NOT NULL CHECK(kind IN ('TEMPLATE','WEIGHT')),
 resource_key varchar(128) NOT NULL CHECK(length(btrim(resource_key))>0),
 document jsonb NOT NULL CHECK(jsonb_typeof(document)='object'),
 version bigint NOT NULL CHECK(version>0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,kind,resource_key)
);
