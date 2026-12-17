BEGIN;
DO $$
DECLARE a record; b record; c record; t timestamptz:=clock_timestamp(); payload jsonb; visitor_name text;
BEGIN
 SELECT * INTO a FROM cn_login_visitor(NULL,NULL,t,604800,10000);
 IF a.visitor_generation IS NULL THEN RAISE EXCEPTION 'allocation failed'; END IF;
 visitor_name:='visitor('||a.visitor_slot||')';
 SELECT * INTO b FROM cn_login_visitor(a.visitor_slot,a.visitor_generation,t+interval '6 days',604800,10000);
 IF b.visitor_generation IS DISTINCT FROM a.visitor_generation OR b.visitor_expiry<>t+interval '13 days' THEN RAISE EXCEPTION 'renewal failed'; END IF;
 IF cn_release_visitors(t+interval '7 days')<>0 THEN RAISE EXCEPTION 'premature release'; END IF;
 payload:=jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'ts',t,'kind','http','event','example','status',200,'duration_ms',5,'ok',true));
 IF NOT cn_visitor_log(a.visitor_slot,a.visitor_generation,t+interval '7 days',payload) THEN RAISE EXCEPTION 'log failed'; END IF;
 IF cn_release_visitors(t+interval '13 days')<>1 THEN RAISE EXCEPTION 'release failed'; END IF;
 IF cn_release_visitors(t+interval '13 days')<>0 THEN RAISE EXCEPTION 'release not idempotent'; END IF;
 SELECT * INTO c FROM cn_login_visitor(NULL,NULL,t+interval '13 days',604800,10000);
 IF c.visitor_slot<>a.visitor_slot OR c.visitor_generation=a.visitor_generation THEN RAISE EXCEPTION 'reuse failed'; END IF;
 IF EXISTS(SELECT 1 FROM cn_login_visitor(a.visitor_slot,a.visitor_generation,t+interval '13 days',604800,10000)) THEN RAISE EXCEPTION 'stale renewal'; END IF;
 IF cn_visitor_log(a.visitor_slot,a.visitor_generation,t+interval '13 days',payload) THEN RAISE EXCEPTION 'stale ingestion'; END IF;
 IF NOT EXISTS(SELECT 1 FROM cn_logs WHERE owner=visitor_name AND event='visitor.released:'||a.visitor_generation) OR NOT EXISTS(SELECT 1 FROM cn_logs WHERE owner=visitor_name AND event='visitor.event:'||a.visitor_generation||':example') THEN RAISE EXCEPTION 'retention failed'; END IF;
END $$;
ROLLBACK;
