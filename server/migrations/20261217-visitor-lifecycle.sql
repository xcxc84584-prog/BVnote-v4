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
