CREATE TABLE IF NOT EXISTS cn_users (
  id text PRIMARY KEY, name text NOT NULL, usage_ms bigint NOT NULL DEFAULT 0,
  request_count bigint NOT NULL DEFAULT 0, cleared_at timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE TABLE IF NOT EXISTS cn_logs (
  owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, ts timestamptz NOT NULL,
  kind text NOT NULL, event text NOT NULL, status integer, duration_ms integer, ok boolean,
  PRIMARY KEY(owner,id)
);
CREATE INDEX IF NOT EXISTS cn_logs_ts ON cn_logs(ts);
CREATE INDEX IF NOT EXISTS cn_logs_owner_ts ON cn_logs(owner,ts DESC);
-- Receipts survive detailed log deletion, preventing replay from inflating counters.
CREATE TABLE IF NOT EXISTS cn_receipts (owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, PRIMARY KEY(owner,id));
CREATE TABLE IF NOT EXISTS cn_requests (owner text NOT NULL REFERENCES cn_users(id), ts timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS cn_requests_ts ON cn_requests(ts);
CREATE TABLE IF NOT EXISTS cn_settings (id boolean PRIMARY KEY DEFAULT true CHECK(id), retention_days integer NOT NULL DEFAULT 1 CHECK(retention_days BETWEEN 1 AND 365));
INSERT INTO cn_settings(id) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS cn_admin_attempts (key text PRIMARY KEY, bucket bigint NOT NULL, attempts integer NOT NULL);

CREATE TABLE IF NOT EXISTS cn_feedback (owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, sequence bigint GENERATED ALWAYS AS IDENTITY, rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5), subject text NOT NULL CHECK(char_length(subject) BETWEEN 1 AND 100), content text NOT NULL CHECK(char_length(content) BETWEEN 1 AND 2000), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(owner,id));
CREATE INDEX IF NOT EXISTS cn_feedback_owner_sequence ON cn_feedback(owner,sequence DESC);
CREATE TABLE IF NOT EXISTS cn_feedback_latest (owner text PRIMARY KEY REFERENCES cn_users(id), id uuid NOT NULL, sequence bigint NOT NULL, rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5), created_at timestamptz NOT NULL, FOREIGN KEY(owner,id) REFERENCES cn_feedback(owner,id));
CREATE INDEX IF NOT EXISTS cn_feedback_latest_sequence ON cn_feedback_latest(sequence DESC);

CREATE TABLE IF NOT EXISTS cn_perf_logs(owner text NOT NULL REFERENCES cn_users(id),id uuid NOT NULL,ts timestamptz NOT NULL,sequence bigint NOT NULL,metrics jsonb NOT NULL,PRIMARY KEY(owner,id));
CREATE INDEX IF NOT EXISTS cn_perf_logs_owner_ts ON cn_perf_logs(owner,ts DESC,sequence DESC,id DESC);
CREATE INDEX IF NOT EXISTS cn_perf_logs_ts ON cn_perf_logs(ts);
CREATE TABLE IF NOT EXISTS cn_perf_latest(owner text PRIMARY KEY REFERENCES cn_users(id),id uuid NOT NULL,ts timestamptz NOT NULL,sequence bigint NOT NULL,metrics jsonb NOT NULL);

-- Feedback mail lifecycle, independent rating statistics and immutable diagnostic snapshots.
BEGIN;
ALTER TABLE cn_feedback ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'unread' CHECK(state IN ('unread','read','archived'));
ALTER TABLE cn_feedback ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE cn_feedback_latest DROP CONSTRAINT IF EXISTS cn_feedback_latest_owner_id_fkey;
CREATE INDEX IF NOT EXISTS cn_feedback_state_sequence ON cn_feedback(state,sequence DESC);
CREATE INDEX IF NOT EXISTS cn_feedback_expiry ON cn_feedback(expires_at) WHERE expires_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS cn_feedback_receipts(
 owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, PRIMARY KEY(owner,id)
);
INSERT INTO cn_feedback_receipts(owner,id) SELECT owner,id FROM cn_feedback ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS cn_feedback_backup_receipts(
 owner text NOT NULL REFERENCES cn_users(id), source_type text NOT NULL CHECK(source_type IN ('log','chain')), source_id uuid NOT NULL,
 PRIMARY KEY(owner,source_type,source_id)
);
CREATE TABLE IF NOT EXISTS cn_feedback_attachments(
 owner text NOT NULL, feedback_id uuid NOT NULL, source_type text NOT NULL, source_id uuid NOT NULL,
 source_ts timestamptz NOT NULL, payload jsonb NOT NULL,
 PRIMARY KEY(owner,source_type,source_id),
 FOREIGN KEY(owner,feedback_id) REFERENCES cn_feedback(owner,id) ON DELETE CASCADE,
 FOREIGN KEY(owner,source_type,source_id) REFERENCES cn_feedback_backup_receipts(owner,source_type,source_id)
);
CREATE INDEX IF NOT EXISTS cn_feedback_attachment_mail ON cn_feedback_attachments(owner,feedback_id,source_type,source_ts,source_id);
COMMIT;

-- v0.0.64: retain mail bodies, configure polling and attachment retention.
BEGIN;
ALTER TABLE cn_settings ADD COLUMN IF NOT EXISTS log_poll_seconds integer NOT NULL DEFAULT 15 CHECK(log_poll_seconds IN (5,10,15,30,60,120,300));
ALTER TABLE cn_settings ADD COLUMN IF NOT EXISTS read_attachment_hours integer NOT NULL DEFAULT 24 CHECK(read_attachment_hours IN (1,6,12,24,48,72,168));
ALTER TABLE cn_settings ADD COLUMN IF NOT EXISTS log_reset_at timestamptz NOT NULL DEFAULT '-infinity';
ALTER TABLE cn_feedback ADD COLUMN IF NOT EXISTS read_at timestamptz;
UPDATE cn_feedback SET read_at=expires_at-interval '24 hours' WHERE state='read' AND read_at IS NULL AND expires_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS cn_admin_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), event text NOT NULL);
COMMIT;

-- Upgrade guard: legacy workers must not delete feedback bodies during deployment.
CREATE OR REPLACE FUNCTION cn_preserve_feedback_body() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END; $$;
DROP TRIGGER IF EXISTS cn_feedback_preserve_body ON cn_feedback;
CREATE TRIGGER cn_feedback_preserve_body BEFORE DELETE ON cn_feedback FOR EACH ROW EXECUTE FUNCTION cn_preserve_feedback_body();

CREATE TABLE IF NOT EXISTS cn_drive_credentials (
 owner text PRIMARY KEY REFERENCES cn_users(id),
 encrypted_refresh text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cn_drive_bindings (
 owner text NOT NULL REFERENCES cn_users(id),
 scope text NOT NULL,
 folder_id text NOT NULL,
 folder_name text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner,scope)
);
CREATE TABLE IF NOT EXISTS cn_drive_oauth_states (
 state_hash text PRIMARY KEY,
 owner text NOT NULL REFERENCES cn_users(id),
 scope text NOT NULL,
 verifier text NOT NULL,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cn_drive_oauth_expiry ON cn_drive_oauth_states(expires_at);

-- Agent grants and one-time approvals. Apply before Worker deployment.
CREATE TABLE IF NOT EXISTS cn_agent_grants (
 id uuid PRIMARY KEY, owner text NOT NULL REFERENCES cn_users(id), scope text NOT NULL,
 folder_id text NOT NULL, permissions jsonb NOT NULL, allowall boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(owner,scope) REFERENCES cn_drive_bindings(owner,scope) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cn_agent_grants_owner_scope ON cn_agent_grants(owner,scope,expires_at);
CREATE TABLE IF NOT EXISTS cn_agent_approvals (
 id uuid PRIMARY KEY, owner text NOT NULL REFERENCES cn_users(id), scope text NOT NULL,
 folder_id text NOT NULL, expires_at timestamptz NOT NULL,
 FOREIGN KEY(owner,scope) REFERENCES cn_drive_bindings(owner,scope) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cn_agent_approvals_expiry ON cn_agent_approvals(expires_at);

BEGIN;
ALTER TABLE cn_agent_grants ALTER COLUMN expires_at DROP NOT NULL;
ALTER TABLE cn_agent_approvals ADD COLUMN IF NOT EXISTS duration_minutes integer;
DELETE FROM cn_agent_approvals;
COMMIT;

-- CP-06: run only during CP-10 release, before Worker deploy.
BEGIN;
CREATE TABLE IF NOT EXISTS cn_tsac_receipts (
 owner text NOT NULL REFERENCES cn_users(id),
 root_id text NOT NULL,
 operation_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
 state text NOT NULL CHECK (state IN ('applying','ack','uncertain')),
 version text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner,root_id,operation_id)
);
CREATE INDEX IF NOT EXISTS cn_tsac_receipts_batch ON cn_tsac_receipts(owner,root_id,batch_id);
COMMIT;

-- CP-08: additive receipt target binding, apply after 006 at CP-10.
BEGIN;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_kind text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_container text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_id text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS remote_file_id text;
COMMIT;

-- Draft rules only; does not grant execution authority.
CREATE TABLE IF NOT EXISTS cn_agent_permission_policies (
 owner text NOT NULL REFERENCES cn_users(id) ON DELETE CASCADE,
 scope text NOT NULL CHECK (scope = 'root' OR scope ~* '^repo_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 revision integer NOT NULL CHECK (revision > 0),
 policy jsonb NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner,scope)
);

-- Remote device grants: additive, isolated from storage grants.
CREATE TABLE IF NOT EXISTS cn_remote_devices (owner text NOT NULL REFERENCES cn_users(id) ON DELETE CASCADE,device_id uuid NOT NULL,digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),expires_at timestamptz,revoked_at timestamptz,PRIMARY KEY(owner,device_id));
CREATE INDEX IF NOT EXISTS cn_remote_devices_expiry ON cn_remote_devices(expires_at);

-- Per-account transfer settings. Run before deploying the Worker.
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_throughput_mib integer NOT NULL DEFAULT 32 CHECK(transfer_throughput_mib BETWEEN 1 AND 128);
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_limit_mib integer NOT NULL DEFAULT 1024 CHECK(transfer_limit_mib IN (64,128,256,512,1024,2048,4096,8192));
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_revision bigint NOT NULL DEFAULT 0 CHECK(transfer_revision>=0);
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_cloud_next_at timestamptz NOT NULL DEFAULT '-infinity';

-- Account administration migration: preserve earliest currently retained account log as a one-time
-- registration estimate. New accounts receive the database clock on INSERT.
BEGIN;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS registered_at timestamptz;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS registration_source text;
WITH first_log AS (
 SELECT owner,min(ts) AS first_at
 FROM (SELECT owner,ts FROM cn_logs UNION ALL SELECT owner,ts FROM cn_perf_logs) AS retained
 GROUP BY owner
)
UPDATE cn_users u SET registered_at=f.first_at,registration_source='earliest_log'
FROM first_log f WHERE u.id=f.owner AND u.registration_source IS NULL;
UPDATE cn_users SET registration_source='unknown' WHERE registration_source IS NULL;
ALTER TABLE cn_users ALTER COLUMN registered_at SET DEFAULT clock_timestamp();
ALTER TABLE cn_users ALTER COLUMN registration_source SET DEFAULT 'recorded';
ALTER TABLE cn_users ALTER COLUMN registration_source SET NOT NULL;
CREATE INDEX IF NOT EXISTS cn_users_registered_at ON cn_users(registered_at) WHERE registered_at IS NOT NULL;
COMMIT;

-- Administrator managed membership. No public enrollment.
BEGIN;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS member_since timestamptz;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS blacklisted_at timestamptz;
CREATE INDEX IF NOT EXISTS cn_users_members ON cn_users(id) WHERE member_since IS NOT NULL;
CREATE INDEX IF NOT EXISTS cn_users_blacklisted ON cn_users(id) WHERE blacklisted_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS cn_account_list_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner text NOT NULL REFERENCES cn_users(id),
 list text NOT NULL CHECK(list IN ('members','blocked')),
 enabled boolean NOT NULL,
 ts timestamptz NOT NULL DEFAULT clock_timestamp()
);
COMMIT;

-- Independent, administrator-managed developer entitlement; existing accounts default to disabled.
BEGIN;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS developer_since timestamptz;
CREATE INDEX IF NOT EXISTS cn_users_developers ON cn_users(id) WHERE developer_since IS NOT NULL;
ALTER TABLE cn_account_list_audit DROP CONSTRAINT IF EXISTS cn_account_list_audit_list_check;
ALTER TABLE cn_account_list_audit ADD CONSTRAINT cn_account_list_audit_list_check CHECK(list IN ('members','developers','blocked'));
COMMIT;

-- Owner-scoped, content-addressed repository backups. No Drive/MCP changes.
BEGIN;
CREATE TABLE IF NOT EXISTS cn_backup_state (
 owner text PRIMARY KEY REFERENCES cn_users(id) ON DELETE CASCADE,
 active uuid, staging uuid, expires_at timestamptz,
 CHECK ((staging IS NULL)=(expires_at IS NULL))
);
CREATE TABLE IF NOT EXISTS cn_backup_entry (
 owner text NOT NULL REFERENCES cn_backup_state(owner) ON DELETE CASCADE,
 revision uuid NOT NULL, path text NOT NULL, kind text NOT NULL CHECK(kind IN ('file','directory')),
 size bigint NOT NULL CHECK(size>=0), hashes jsonb NOT NULL CHECK(jsonb_typeof(hashes)='array'),
 PRIMARY KEY(owner,revision,path)
);
CREATE INDEX IF NOT EXISTS cn_backup_entry_hashes ON cn_backup_entry USING gin(hashes jsonb_path_ops);
CREATE TABLE IF NOT EXISTS cn_backup_chunk (
 owner text NOT NULL REFERENCES cn_backup_state(owner) ON DELETE CASCADE,
 hash text NOT NULL CHECK(hash ~ '^[0-9a-f]{64}$'), data bytea NOT NULL,
 PRIMARY KEY(owner,hash)
);
CREATE OR REPLACE FUNCTION cn_backup_gc(p_owner text) RETURNS void LANGUAGE sql AS $$
 DELETE FROM cn_backup_chunk c WHERE c.owner=p_owner AND NOT EXISTS
 (SELECT 1 FROM cn_backup_entry e WHERE e.owner=c.owner AND e.hashes @> jsonb_build_array(c.hash));
$$;
CREATE OR REPLACE FUNCTION cn_backup_op(p_owner text,p_op text,p jsonb,p_chunk integer,p_file bigint,p_max bigint,p_entries integer,p_page integer,p_lease integer)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE u cn_users%ROWTYPE; s cn_backup_state%ROWTYPE; rev uuid; sid uuid; v_path text; v_kind text; v_size bigint; v_hash text; v_hashes jsonb; v_data bytea; v_rows jsonb; n bigint;
BEGIN
 SELECT * INTO u FROM cn_users WHERE id=p_owner FOR UPDATE;
 IF NOT FOUND OR u.blacklisted_at IS NOT NULL THEN RETURN jsonb_build_object('error','account_blocked'); END IF;
 IF u.member_since IS NULL THEN RETURN jsonb_build_object('error','member_required'); END IF;
 INSERT INTO cn_backup_state(owner) VALUES(p_owner) ON CONFLICT DO NOTHING;
 SELECT * INTO s FROM cn_backup_state WHERE owner=p_owner FOR UPDATE;
 rev:=NULLIF(p->>'revision','')::uuid; sid:=NULLIF(p->>'session','')::uuid;
 IF p_op='status' THEN RETURN jsonb_build_object('revision',s.active); END IF;
 IF p_op IN ('list','read') THEN
  IF rev IS DISTINCT FROM s.active OR rev IS NULL THEN RETURN jsonb_build_object('error','revision_changed'); END IF;
  IF p_op='list' THEN
   SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.path COLLATE "C"),'[]'::jsonb) INTO v_rows FROM
    (SELECT path,kind,size,hashes FROM cn_backup_entry WHERE owner=p_owner AND revision=rev AND path COLLATE "C">coalesce(p->>'cursor','') COLLATE "C" ORDER BY path COLLATE "C" LIMIT p_page) q;
   RETURN jsonb_build_object('rows',v_rows,'cursor',CASE WHEN jsonb_array_length(v_rows)=p_page THEN v_rows->(p_page-1)->>'path' ELSE NULL END);
  END IF;
  v_hash:=p->>'hash';
  SELECT c.data INTO v_data FROM cn_backup_chunk c WHERE c.owner=p_owner AND c.hash=v_hash
   AND EXISTS(SELECT 1 FROM cn_backup_entry e WHERE e.owner=p_owner AND e.revision=rev AND e.hashes @> jsonb_build_array(v_hash));
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  RETURN jsonb_build_object('hash',v_hash,'data',encode(v_data,'base64'));
 END IF;
 IF p_op='begin' THEN
  IF sid IS NULL OR rev IS DISTINCT FROM s.active THEN RETURN jsonb_build_object('error','revision_changed'); END IF;
  IF s.staging=sid AND s.expires_at>now() THEN RETURN jsonb_build_object('session',sid); END IF;
  IF s.staging IS NOT NULL AND s.expires_at>now() THEN RETURN jsonb_build_object('error','backup_busy'); END IF;
  IF s.staging IS NOT NULL THEN DELETE FROM cn_backup_entry WHERE owner=p_owner AND revision=s.staging; PERFORM cn_backup_gc(p_owner); END IF;
  IF sid=s.active THEN RETURN jsonb_build_object('error','invalid_session'); END IF;
  INSERT INTO cn_backup_entry(owner,revision,path,kind,size,hashes)
   SELECT owner,sid,path,kind,size,hashes FROM cn_backup_entry WHERE owner=p_owner AND revision=s.active;
  UPDATE cn_backup_state SET staging=sid,expires_at=now()+p_lease*interval '1 second' WHERE owner=p_owner;
  RETURN jsonb_build_object('session',sid);
 END IF;
 IF p_op='commit' AND sid IS NOT NULL AND sid=s.active THEN RETURN jsonb_build_object('revision',sid); END IF;
 IF sid IS NULL OR sid IS DISTINCT FROM s.staging OR s.expires_at<=now() THEN RETURN jsonb_build_object('error','invalid_session'); END IF;
 UPDATE cn_backup_state SET expires_at=now()+p_lease*interval '1 second' WHERE owner=p_owner;
 IF p_op='abort' THEN
  DELETE FROM cn_backup_entry WHERE owner=p_owner AND revision=sid;
  UPDATE cn_backup_state SET staging=NULL,expires_at=NULL WHERE owner=p_owner;
  PERFORM cn_backup_gc(p_owner); RETURN jsonb_build_object('ok',true);
 ELSIF p_op='missing' THEN
  SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO v_rows FROM jsonb_array_elements_text(p->'hashes') x
   WHERE NOT EXISTS(SELECT 1 FROM cn_backup_chunk c WHERE c.owner=p_owner AND c.hash=x);
  RETURN jsonb_build_object('hashes',v_rows);
 ELSIF p_op='chunk' THEN
  v_hash:=p->>'hash'; v_data:=decode(p->>'data','base64');
  IF octet_length(v_data)<1 OR octet_length(v_data)>p_chunk OR encode(sha256(v_data),'hex')<>v_hash THEN RETURN jsonb_build_object('error','checksum'); END IF;
  IF NOT EXISTS(SELECT 1 FROM cn_backup_chunk WHERE owner=p_owner AND hash=v_hash) THEN
   SELECT coalesce(sum(octet_length(data)),0) INTO n FROM cn_backup_chunk WHERE owner=p_owner;
   IF n+octet_length(v_data)>2*p_max THEN RETURN jsonb_build_object('error','backup_limit'); END IF;
   INSERT INTO cn_backup_chunk(owner,hash,data) VALUES(p_owner,v_hash,v_data);
  END IF;
  RETURN jsonb_build_object('ok',true);
 ELSIF p_op='remove' THEN
  DELETE FROM cn_backup_entry WHERE owner=p_owner AND revision=sid AND path=p->>'path';
  RETURN jsonb_build_object('ok',true);
 ELSIF p_op='entry' THEN
  v_path:=p->>'path'; v_kind:=p->>'kind'; v_size:=(p->>'size')::bigint; v_hashes:=p->'hashes';
  IF v_size<0 OR v_size>p_file OR (v_kind='directory' AND (v_size<>0 OR v_hashes<>'[]'::jsonb)) OR jsonb_array_length(v_hashes)<>ceil(v_size::numeric/p_chunk) THEN RETURN jsonb_build_object('error','invalid_entry'); END IF;
  IF NOT EXISTS(SELECT 1 FROM cn_backup_entry WHERE owner=p_owner AND revision=sid AND path=v_path) AND (SELECT count(*) FROM cn_backup_entry WHERE owner=p_owner AND revision=sid)>=p_entries THEN RETURN jsonb_build_object('error','backup_limit'); END IF;
  INSERT INTO cn_backup_entry(owner,revision,path,kind,size,hashes) VALUES(p_owner,sid,v_path,v_kind,v_size,v_hashes)
   ON CONFLICT(owner,revision,path) DO UPDATE SET kind=excluded.kind,size=excluded.size,hashes=excluded.hashes;
  RETURN jsonb_build_object('ok',true);
 ELSIF p_op='commit' THEN
  SELECT coalesce(sum(size),0) INTO n FROM cn_backup_entry WHERE owner=p_owner AND revision=sid;
  IF n>p_max THEN RETURN jsonb_build_object('error','backup_limit'); END IF;
  IF EXISTS(SELECT 1 FROM cn_backup_entry e WHERE e.owner=p_owner AND e.revision=sid GROUP BY lower(normalize(e.path,NFC)) HAVING count(*)>1) THEN RETURN jsonb_build_object('error','path_collision'); END IF;
  IF EXISTS(SELECT 1 FROM cn_backup_entry e WHERE e.owner=p_owner AND e.revision=sid AND strpos(e.path,'/')>0 AND NOT EXISTS
    (SELECT 1 FROM cn_backup_entry d WHERE d.owner=e.owner AND d.revision=e.revision AND d.path=regexp_replace(e.path,'/[^/]+$','') AND d.kind='directory')) THEN RETURN jsonb_build_object('error','invalid_parent'); END IF;
  IF EXISTS(SELECT 1 FROM cn_backup_entry e CROSS JOIN LATERAL jsonb_array_elements_text(e.hashes) WITH ORDINALITY h(hash,idx)
    LEFT JOIN cn_backup_chunk c ON c.owner=e.owner AND c.hash=h.hash
    WHERE e.owner=p_owner AND e.revision=sid AND (c.hash IS NULL OR octet_length(c.data)<>least(p_chunk::bigint,e.size-(h.idx-1)*p_chunk))) THEN RETURN jsonb_build_object('error','missing_chunk'); END IF;
  UPDATE cn_backup_state SET active=sid,staging=NULL,expires_at=NULL WHERE owner=p_owner;
  DELETE FROM cn_backup_entry WHERE owner=p_owner AND revision<>sid;
  PERFORM cn_backup_gc(p_owner);
  RETURN jsonb_build_object('revision',sid);
 END IF;
 RETURN jsonb_build_object('error','invalid_operation');
END;
$$;
CREATE OR REPLACE FUNCTION cn_backup_cleanup() RETURNS void LANGUAGE plpgsql AS $$
DECLARE s cn_backup_state%ROWTYPE;
BEGIN
 FOR s IN SELECT * FROM cn_backup_state WHERE staging IS NOT NULL AND expires_at<=now() FOR UPDATE SKIP LOCKED LOOP
  DELETE FROM cn_backup_entry WHERE owner=s.owner AND revision=s.staging;
  UPDATE cn_backup_state SET staging=NULL,expires_at=NULL WHERE owner=s.owner;
  PERFORM cn_backup_gc(s.owner);
 END LOOP;
END;
$$;
COMMIT;

-- Owner-scoped, content-addressed repository backups. No Drive/MCP changes.
BEGIN;
CREATE TABLE IF NOT EXISTS cn_study_backup_state (
 owner text PRIMARY KEY REFERENCES cn_users(id) ON DELETE CASCADE,
 active uuid, staging uuid, expires_at timestamptz,
 CHECK ((staging IS NULL)=(expires_at IS NULL))
);
CREATE TABLE IF NOT EXISTS cn_study_backup_entry (
 owner text NOT NULL REFERENCES cn_study_backup_state(owner) ON DELETE CASCADE,
 revision uuid NOT NULL, path text NOT NULL, kind text NOT NULL CHECK(kind IN ('file','directory')),
 size bigint NOT NULL CHECK(size>=0), hashes jsonb NOT NULL CHECK(jsonb_typeof(hashes)='array'),
 PRIMARY KEY(owner,revision,path)
);
CREATE INDEX IF NOT EXISTS cn_study_backup_entry_hashes ON cn_study_backup_entry USING gin(hashes jsonb_path_ops);
CREATE TABLE IF NOT EXISTS cn_study_backup_chunk (
 owner text NOT NULL REFERENCES cn_study_backup_state(owner) ON DELETE CASCADE,
 hash text NOT NULL CHECK(hash ~ '^[0-9a-f]{64}$'), data bytea NOT NULL,
 PRIMARY KEY(owner,hash)
);
CREATE OR REPLACE FUNCTION cn_study_backup_gc(p_owner text) RETURNS void LANGUAGE sql AS $$
 DELETE FROM cn_study_backup_chunk c WHERE c.owner=p_owner AND NOT EXISTS
 (SELECT 1 FROM cn_study_backup_entry e WHERE e.owner=c.owner AND e.hashes @> jsonb_build_array(c.hash));
$$;
CREATE OR REPLACE FUNCTION cn_study_backup_op(p_owner text,p_op text,p jsonb,p_chunk integer,p_file bigint,p_max bigint,p_entries integer,p_page integer,p_lease integer)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE u cn_users%ROWTYPE; s cn_study_backup_state%ROWTYPE; rev uuid; sid uuid; v_path text; v_kind text; v_size bigint; v_hash text; v_hashes jsonb; v_data bytea; v_rows jsonb; n bigint;
BEGIN
 SELECT * INTO u FROM cn_users WHERE id=p_owner FOR UPDATE;
 IF NOT FOUND OR u.blacklisted_at IS NOT NULL THEN RETURN jsonb_build_object('error','account_blocked'); END IF;
 IF u.member_since IS NULL THEN RETURN jsonb_build_object('error','member_required'); END IF;
 INSERT INTO cn_study_backup_state(owner) VALUES(p_owner) ON CONFLICT DO NOTHING;
 SELECT * INTO s FROM cn_study_backup_state WHERE owner=p_owner FOR UPDATE;
 rev:=NULLIF(p->>'revision','')::uuid; sid:=NULLIF(p->>'session','')::uuid;
 IF p_op='status' THEN RETURN jsonb_build_object('revision',s.active); END IF;
 IF p_op IN ('list','read') THEN
  IF rev IS DISTINCT FROM s.active OR rev IS NULL THEN RETURN jsonb_build_object('error','revision_changed'); END IF;
  IF p_op='list' THEN
   SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.path COLLATE "C"),'[]'::jsonb) INTO v_rows FROM
    (SELECT path,kind,size,hashes FROM cn_study_backup_entry WHERE owner=p_owner AND revision=rev AND path COLLATE "C">coalesce(p->>'cursor','') COLLATE "C" ORDER BY path COLLATE "C" LIMIT p_page) q;
   RETURN jsonb_build_object('rows',v_rows,'cursor',CASE WHEN jsonb_array_length(v_rows)=p_page THEN v_rows->(p_page-1)->>'path' ELSE NULL END);
  END IF;
  v_hash:=p->>'hash';
  SELECT c.data INTO v_data FROM cn_study_backup_chunk c WHERE c.owner=p_owner AND c.hash=v_hash
   AND EXISTS(SELECT 1 FROM cn_study_backup_entry e WHERE e.owner=p_owner AND e.revision=rev AND e.hashes @> jsonb_build_array(v_hash));
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  RETURN jsonb_build_object('hash',v_hash,'data',encode(v_data,'base64'));
 END IF;
 IF p_op='begin' THEN
  IF sid IS NULL OR rev IS DISTINCT FROM s.active THEN RETURN jsonb_build_object('error','revision_changed'); END IF;
  IF s.staging=sid AND s.expires_at>now() THEN RETURN jsonb_build_object('session',sid); END IF;
  IF s.staging IS NOT NULL AND s.expires_at>now() THEN RETURN jsonb_build_object('error','backup_busy'); END IF;
  IF s.staging IS NOT NULL THEN DELETE FROM cn_study_backup_entry WHERE owner=p_owner AND revision=s.staging; PERFORM cn_study_backup_gc(p_owner); END IF;
  IF sid=s.active THEN RETURN jsonb_build_object('error','invalid_session'); END IF;
  INSERT INTO cn_study_backup_entry(owner,revision,path,kind,size,hashes)
   SELECT owner,sid,path,kind,size,hashes FROM cn_study_backup_entry WHERE owner=p_owner AND revision=s.active;
  UPDATE cn_study_backup_state SET staging=sid,expires_at=now()+p_lease*interval '1 second' WHERE owner=p_owner;
  RETURN jsonb_build_object('session',sid);
 END IF;
 IF p_op='commit' AND sid IS NOT NULL AND sid=s.active THEN RETURN jsonb_build_object('revision',sid); END IF;
 IF sid IS NULL OR sid IS DISTINCT FROM s.staging OR s.expires_at<=now() THEN RETURN jsonb_build_object('error','invalid_session'); END IF;
 UPDATE cn_study_backup_state SET expires_at=now()+p_lease*interval '1 second' WHERE owner=p_owner;
 IF p_op='abort' THEN
  DELETE FROM cn_study_backup_entry WHERE owner=p_owner AND revision=sid;
  UPDATE cn_study_backup_state SET staging=NULL,expires_at=NULL WHERE owner=p_owner;
  PERFORM cn_study_backup_gc(p_owner); RETURN jsonb_build_object('ok',true);
 ELSIF p_op='missing' THEN
  SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO v_rows FROM jsonb_array_elements_text(p->'hashes') x
   WHERE NOT EXISTS(SELECT 1 FROM cn_study_backup_chunk c WHERE c.owner=p_owner AND c.hash=x);
  RETURN jsonb_build_object('hashes',v_rows);
 ELSIF p_op='chunk' THEN
  v_hash:=p->>'hash'; v_data:=decode(p->>'data','base64');
  IF octet_length(v_data)<1 OR octet_length(v_data)>p_chunk OR encode(sha256(v_data),'hex')<>v_hash THEN RETURN jsonb_build_object('error','checksum'); END IF;
  IF NOT EXISTS(SELECT 1 FROM cn_study_backup_chunk WHERE owner=p_owner AND hash=v_hash) THEN
   SELECT coalesce(sum(octet_length(data)),0) INTO n FROM cn_study_backup_chunk WHERE owner=p_owner;
   IF n+octet_length(v_data)>2*p_max THEN RETURN jsonb_build_object('error','backup_limit'); END IF;
   INSERT INTO cn_study_backup_chunk(owner,hash,data) VALUES(p_owner,v_hash,v_data);
  END IF;
  RETURN jsonb_build_object('ok',true);
 ELSIF p_op='remove' THEN
  DELETE FROM cn_study_backup_entry WHERE owner=p_owner AND revision=sid AND path=p->>'path';
  RETURN jsonb_build_object('ok',true);
 ELSIF p_op='entry' THEN
  v_path:=p->>'path'; v_kind:=p->>'kind'; v_size:=(p->>'size')::bigint; v_hashes:=p->'hashes';
  IF v_size<0 OR v_size>p_file OR (v_kind='directory' AND (v_size<>0 OR v_hashes<>'[]'::jsonb)) OR jsonb_array_length(v_hashes)<>ceil(v_size::numeric/p_chunk) THEN RETURN jsonb_build_object('error','invalid_entry'); END IF;
  IF NOT EXISTS(SELECT 1 FROM cn_study_backup_entry WHERE owner=p_owner AND revision=sid AND path=v_path) AND (SELECT count(*) FROM cn_study_backup_entry WHERE owner=p_owner AND revision=sid)>=p_entries THEN RETURN jsonb_build_object('error','backup_limit'); END IF;
  INSERT INTO cn_study_backup_entry(owner,revision,path,kind,size,hashes) VALUES(p_owner,sid,v_path,v_kind,v_size,v_hashes)
   ON CONFLICT(owner,revision,path) DO UPDATE SET kind=excluded.kind,size=excluded.size,hashes=excluded.hashes;
  RETURN jsonb_build_object('ok',true);
 ELSIF p_op='commit' THEN
  SELECT coalesce(sum(size),0) INTO n FROM cn_study_backup_entry WHERE owner=p_owner AND revision=sid;
  IF n>p_max THEN RETURN jsonb_build_object('error','backup_limit'); END IF;
  IF EXISTS(SELECT 1 FROM cn_study_backup_entry e WHERE e.owner=p_owner AND e.revision=sid GROUP BY lower(normalize(e.path,NFC)) HAVING count(*)>1) THEN RETURN jsonb_build_object('error','path_collision'); END IF;
  IF EXISTS(SELECT 1 FROM cn_study_backup_entry e WHERE e.owner=p_owner AND e.revision=sid AND strpos(e.path,'/')>0 AND NOT EXISTS
    (SELECT 1 FROM cn_study_backup_entry d WHERE d.owner=e.owner AND d.revision=e.revision AND d.path=regexp_replace(e.path,'/[^/]+$','') AND d.kind='directory')) THEN RETURN jsonb_build_object('error','invalid_parent'); END IF;
  IF EXISTS(SELECT 1 FROM cn_study_backup_entry e CROSS JOIN LATERAL jsonb_array_elements_text(e.hashes) WITH ORDINALITY h(hash,idx)
    LEFT JOIN cn_study_backup_chunk c ON c.owner=e.owner AND c.hash=h.hash
    WHERE e.owner=p_owner AND e.revision=sid AND (c.hash IS NULL OR octet_length(c.data)<>least(p_chunk::bigint,e.size-(h.idx-1)*p_chunk))) THEN RETURN jsonb_build_object('error','missing_chunk'); END IF;
  UPDATE cn_study_backup_state SET active=sid,staging=NULL,expires_at=NULL WHERE owner=p_owner;
  DELETE FROM cn_study_backup_entry WHERE owner=p_owner AND revision<>sid;
  PERFORM cn_study_backup_gc(p_owner);
  RETURN jsonb_build_object('revision',sid);
 END IF;
 RETURN jsonb_build_object('error','invalid_operation');
END;
$$;
CREATE OR REPLACE FUNCTION cn_study_backup_cleanup() RETURNS void LANGUAGE plpgsql AS $$
DECLARE s cn_study_backup_state%ROWTYPE;
BEGIN
 FOR s IN SELECT * FROM cn_study_backup_state WHERE staging IS NOT NULL AND expires_at<=now() FOR UPDATE SKIP LOCKED LOOP
  DELETE FROM cn_study_backup_entry WHERE owner=s.owner AND revision=s.staging;
  UPDATE cn_study_backup_state SET staging=NULL,expires_at=NULL WHERE owner=s.owner;
  PERFORM cn_study_backup_gc(s.owner);
 END LOOP;
END;
$$;
COMMIT;
-- Visitor aliases are recyclable; the generation is never recycled.
-- cn_users retains only the log visitor_name and aggregate counters, not a login credential.
BEGIN;
CREATE TABLE IF NOT EXISTS cn_visitor_slots (
 slot bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 generation uuid UNIQUE,
 allocated_at timestamptz,
 last_login_at timestamptz,
 expires_at timestamptz,
 CHECK ((generation IS NULL AND allocated_at IS NULL AND last_login_at IS NULL AND expires_at IS NULL)
     OR (generation IS NOT NULL AND allocated_at IS NOT NULL AND last_login_at IS NOT NULL AND expires_at > last_login_at))
);
CREATE INDEX IF NOT EXISTS cn_visitor_expiry ON cn_visitor_slots(expires_at) WHERE generation IS NOT NULL;

CREATE OR REPLACE FUNCTION cn_release_visitors(p_now timestamptz)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v cn_visitor_slots%ROWTYPE; n bigint:=0;
BEGIN
 -- Locks serialize release with renewal, ingestion and allocation.
 FOR v IN SELECT * FROM cn_visitor_slots WHERE expires_at<=p_now ORDER BY slot FOR UPDATE SKIP LOCKED LOOP
  INSERT INTO cn_logs(owner,id,ts,kind,event,ok)
  VALUES('visitor('||v.slot||')',gen_random_uuid(),p_now,'session','visitor.released:'||v.generation,true);
  UPDATE cn_visitor_slots SET generation=NULL,allocated_at=NULL,last_login_at=NULL,expires_at=NULL WHERE slot=v.slot;
  n:=n+1;
 END LOOP;
 RETURN n;
END $$;

CREATE OR REPLACE FUNCTION cn_login_visitor(p_slot bigint,p_generation uuid,p_now timestamptz,p_ttl integer,p_limit integer)
RETURNS TABLE(visitor_slot bigint,visitor_generation uuid,visitor_expiry timestamptz) LANGUAGE plpgsql AS $$
DECLARE v cn_visitor_slots%ROWTYPE; visitor_name text; new_generation uuid;
BEGIN
 IF p_ttl<=0 OR p_limit<=0 THEN RAISE EXCEPTION 'visitor_config'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('cluster-note-visitor-allocator',0));
 PERFORM cn_release_visitors(p_now);
 IF p_slot IS NOT NULL AND p_generation IS NOT NULL THEN
  SELECT * INTO v FROM cn_visitor_slots WHERE slot=p_slot AND generation=p_generation AND expires_at>p_now FOR UPDATE;
  -- A stale credential cannot extend or inherit a new generation.
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE cn_visitor_slots SET last_login_at=p_now,expires_at=p_now+make_interval(secs=>p_ttl) WHERE slot=v.slot RETURNING * INTO v;
  INSERT INTO cn_logs(owner,id,ts,kind,event,ok) VALUES('visitor('||v.slot||')',gen_random_uuid(),p_now,'session','visitor.login:'||v.generation,true);
 ELSE
  SELECT * INTO v FROM cn_visitor_slots WHERE generation IS NULL ORDER BY slot LIMIT 1 FOR UPDATE;
  new_generation:=gen_random_uuid();
  IF FOUND THEN
   UPDATE cn_visitor_slots SET generation=new_generation,allocated_at=p_now,last_login_at=p_now,expires_at=p_now+make_interval(secs=>p_ttl) WHERE slot=v.slot RETURNING * INTO v;
  ELSE
   IF (SELECT count(*) FROM cn_visitor_slots)>=p_limit THEN RETURN; END IF;
   INSERT INTO cn_visitor_slots(generation,allocated_at,last_login_at,expires_at) VALUES(new_generation,p_now,p_now,p_now+make_interval(secs=>p_ttl)) RETURNING * INTO v;
  END IF;
  visitor_name:='visitor('||v.slot||')';
  INSERT INTO cn_users(id,name,registration_source) VALUES(visitor_name,visitor_name,'visitor') ON CONFLICT(id) DO NOTHING;
  INSERT INTO cn_logs(owner,id,ts,kind,event,ok) VALUES(visitor_name,gen_random_uuid(),p_now,'session','visitor.allocated:'||v.generation,true);
 END IF;
 RETURN QUERY SELECT v.slot,v.generation,v.expires_at;
END $$;

-- Every ingestion authenticates the exact generation and checks the lease inside a row lock.
-- Event names are prefixed server-side, so an old owner cannot spoof another lifecycle.
CREATE OR REPLACE FUNCTION cn_visitor_log(p_slot bigint,p_generation uuid,p_now timestamptz,p_events jsonb)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE v cn_visitor_slots%ROWTYPE; visitor_name text; added_usage bigint;
BEGIN
 SELECT * INTO v FROM cn_visitor_slots WHERE slot=p_slot AND generation=p_generation AND expires_at>p_now FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 visitor_name:='visitor('||v.slot||')';
 WITH fresh AS (
  INSERT INTO cn_logs(owner,id,ts,kind,event,status,duration_ms,ok)
  SELECT visitor_name,e.id,e.ts,e.kind,'visitor.event:'||v.generation||':'||e.event,e.status,e.duration_ms,e.ok
  FROM jsonb_to_recordset(p_events) AS e(id uuid,ts timestamptz,kind text,event text,status integer,duration_ms integer,ok boolean)
  WHERE e.ts>=v.allocated_at AND e.ts<=p_now+interval '1 minute'
  ON CONFLICT(owner,id) DO NOTHING RETURNING kind,duration_ms
 ) SELECT coalesce(sum(duration_ms) FILTER(WHERE kind='usage'),0) INTO added_usage FROM fresh;
 UPDATE cn_users SET usage_ms=usage_ms+added_usage,request_count=request_count+1 WHERE id=visitor_name;
 INSERT INTO cn_requests(owner) VALUES(visitor_name);
 RETURN true;
END $$;
COMMIT;
