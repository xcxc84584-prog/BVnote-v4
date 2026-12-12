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
 IF u.developer_since IS NULL THEN RETURN jsonb_build_object('error','developer_required'); END IF;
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
