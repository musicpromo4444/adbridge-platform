-- Website and app inventory belongs to the Creator account type.
-- Keep the legacy publisher role accepted for existing accounts during transition.
DO $$
DECLARE
  v_definition text;
  v_old text := 'p.role = ''publisher''';
  v_new text := 'p.role in (''creator'',''publisher'')';
BEGIN
  v_definition := pg_get_functiondef('private.rotate_publisher_tracking_key(uuid,uuid,text)'::regprocedure);
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Creator role marker missing in rotate tracking key function'; END IF;
  EXECUTE replace(v_definition,v_old,v_new);

  v_definition := pg_get_functiondef('private.revoke_publisher_tracking_key(uuid,uuid)'::regprocedure);
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Creator role marker missing in revoke tracking key function'; END IF;
  EXECUTE replace(v_definition,v_old,v_new);
END $$;