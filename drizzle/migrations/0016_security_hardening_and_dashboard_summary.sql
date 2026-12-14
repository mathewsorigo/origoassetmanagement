REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.qa_audit_actor() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.qa_asset_consistency() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.allow_email_atomic(text, text, text[], text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.finalize_access_invite(uuid, text, text, text[]) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_access_roles_atomic(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.allow_email_atomic(text, text, text[], text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finalize_access_invite(uuid, text, text, text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_access_roles_atomic(uuid, text[]) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_manager(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_operator(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_manager(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_operator(uuid) TO authenticated, service_role;

ALTER FUNCTION public.touch_updated_at() SET search_path = public;
ALTER FUNCTION public.qa_assert_operator() SET search_path = public;
ALTER FUNCTION public.qa_validate_asset() SET search_path = public;
ALTER FUNCTION public.qa_checklist() SET search_path = public;
ALTER FUNCTION public.qa_inventory_immutable() SET search_path = public;

CREATE OR REPLACE FUNCTION public.qa_audit_actor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_email text;
BEGIN
 IF auth.uid() IS NOT NULL THEN
   NEW.actor_id := auth.uid();
   SELECT email INTO v_email FROM profiles WHERE id = NEW.actor_id;
   NEW.actor_email := COALESCE(v_email, auth.jwt()->>'email', 'Conta ' || NEW.actor_id::text);
 ELSIF NEW.actor_id IS NOT NULL AND NEW.actor_email IS NULL THEN
   SELECT email INTO NEW.actor_email FROM profiles WHERE id=NEW.actor_id;
   NEW.actor_email := COALESCE(NEW.actor_email, 'Conta ' || NEW.actor_id::text);
 END IF;
 RETURN NEW;
END $function$;
REVOKE EXECUTE ON FUNCTION public.qa_audit_actor() FROM PUBLIC, anon, authenticated;

ALTER POLICY "Insert auditoria" ON public.audit_log WITH CHECK (actor_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.dashboard_summary()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
 WITH a AS (
   SELECT id, status, asset_type, lease_end, contract_number, intune_last_sync, bitdefender_installed,
          COALESCE(NULLIF(trim(last_seen_location),''), NULLIF(trim(location),'')) AS loc
   FROM assets WHERE archived_at IS NULL
 )
 SELECT jsonb_build_object(
   'total', (SELECT count(*) FROM a),
   'employees', (SELECT count(*) FROM employees WHERE archived_at IS NULL),
   'by_status', COALESCE((SELECT jsonb_object_agg(k, n) FROM (SELECT status::text k, count(*) n FROM a GROUP BY 1) x), '{}'::jsonb),
   'by_type', COALESCE((SELECT jsonb_object_agg(k, n) FROM (SELECT asset_type::text k, count(*) n FROM a GROUP BY 1) x), '{}'::jsonb),
   'by_month', COALESCE((SELECT jsonb_object_agg(k, n) FROM (
       SELECT to_char(assigned_at AT TIME ZONE 'UTC','YYYY-MM') k, count(*) n FROM assignments
       WHERE assigned_at >= date_trunc('month', now()) - interval '6 months' GROUP BY 1) x), '{}'::jsonb),
   'locations', COALESCE((SELECT jsonb_agg(jsonb_build_object('location', loc, 'total', n)) FROM (
       SELECT loc, count(*) n FROM a WHERE loc IS NOT NULL GROUP BY 1) x), '[]'::jsonb),
   'without_location', (SELECT count(*) FROM a WHERE loc IS NULL),
   'agreements', (SELECT count(*) FROM agreements),
   'signed', (SELECT count(*) FROM agreements WHERE status='assinado'),
   'active', (SELECT count(*) FROM assignments WHERE status='ativo'),
   'contracts', (SELECT count(DISTINCT contract_number) FROM a WHERE NULLIF(trim(contract_number),'') IS NOT NULL),
   'alerts', jsonb_build_object(
     'inactive_holder', (SELECT count(*) FROM assignments s JOIN employees e ON e.id=s.employee_id WHERE s.status='ativo' AND e.status<>'ativo'),
     'stale_checkin', (SELECT count(*) FROM a WHERE status='em_uso' AND (intune_last_sync IS NULL OR intune_last_sync < now() - interval '30 days')),
     'no_bitdefender', (SELECT count(*) FROM a WHERE status='em_uso' AND NOT bitdefender_installed),
     'no_location', (SELECT count(*) FROM a WHERE status='em_uso' AND loc IS NULL),
     'lease_30', (SELECT count(*) FROM a WHERE lease_end >= current_date AND lease_end < current_date + 30),
     'lease_60', (SELECT count(*) FROM a WHERE lease_end >= current_date AND lease_end < current_date + 60),
     'lease_90', (SELECT count(*) FROM a WHERE lease_end >= current_date AND lease_end < current_date + 90),
     'lease_expired', (SELECT count(*) FROM a WHERE lease_end < current_date)
   )
 );
$function$;
REVOKE EXECUTE ON FUNCTION public.dashboard_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_summary() TO authenticated, service_role;