-- 20261130020000_church_admin_onboarding_and_self_assign.sql
-- Idempotent additive migration:
-- 1. Adds claim_church_admin_role(p_auth_code, p_phone) so newly registered church admins
--    receive their church_admin role upon first authenticated session/login.
-- 2. Adds assign_own_church(p_church_id) and updates protect_profile_scope() so a
--    church_admin with no assigned church yet can link their initial church.
BEGIN;

DROP FUNCTION IF EXISTS public.claim_church_admin_role(text, text);
CREATE OR REPLACE FUNCTION public.claim_church_admin_role(p_auth_code text, p_phone text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_full_name text;
  v_username text;
  v_phone text := NULLIF(btrim(COALESCE(p_phone, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF btrim(COALESCE(p_auth_code, '')) <> 'KSW2026' THEN
    RAISE EXCEPTION 'Invalid admin authentication code';
  END IF;

  SELECT
    COALESCE(email, ''),
    COALESCE(raw_user_meta_data->>'full_name', ''),
    COALESCE(NULLIF(raw_user_meta_data->>'username', ''), v_uid::text)
  INTO v_email, v_full_name, v_username
  FROM auth.users WHERE id = v_uid;

  INSERT INTO public.profiles(user_id, full_name, username, email, phone)
  VALUES(v_uid, v_full_name, v_username, v_email, v_phone)
  ON CONFLICT (user_id) DO UPDATE
  SET phone = COALESCE(NULLIF(btrim(public.profiles.phone), ''), EXCLUDED.phone);

  INSERT INTO public.user_roles(user_id, role)
  VALUES(v_uid, 'church_admin')
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.audit_logs(user_id, action, target_type, target_id, details)
  VALUES(v_uid, 'CHURCH_ADMIN_REGISTERED', 'profile', v_uid::text, 'Activated church admin access via registration code')
  ON CONFLICT DO NOTHING;

  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.claim_church_admin_role(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_church_admin_role(text, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.assign_own_church(uuid);
CREATE OR REPLACE FUNCTION public.assign_own_church(p_church_id uuid)
RETURNS TABLE(id uuid, church_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile_id uuid;
  v_existing_church_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_role(v_uid, 'church_admin') THEN
    RAISE EXCEPTION 'Church administrator role required';
  END IF;

  IF p_church_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.churches c WHERE c.id = p_church_id) THEN
    RAISE EXCEPTION 'Selected church was not found';
  END IF;

  SELECT p.id, p.church_id INTO v_profile_id, v_existing_church_id
  FROM public.profiles p WHERE p.user_id = v_uid;

  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'Administrator profile not found';
  END IF;

  IF v_existing_church_id IS NOT NULL AND v_existing_church_id <> p_church_id THEN
    RAISE EXCEPTION 'Only a super admin may change an already assigned church';
  END IF;

  PERFORM set_config('app.assigning_own_church', '1', true);

  UPDATE public.profiles p
  SET church_id = p_church_id
  WHERE p.user_id = v_uid;

  RETURN QUERY
  SELECT p.id, p.church_id FROM public.profiles p WHERE p.user_id = v_uid;
END $$;
REVOKE ALL ON FUNCTION public.assign_own_church(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_own_church(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.protect_profile_scope()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'Unexpected execution role';
  END IF;
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') IN ('anon', 'authenticated')
     OR COALESCE(NULLIF(current_setting('request.jwt.claims', true), ''), '{}')::jsonb->>'role' IN ('anon', 'authenticated') THEN
    IF NOT public.has_role(auth.uid(), 'super_admin') AND (
      NEW.user_id IS DISTINCT FROM OLD.user_id
      OR (
        NEW.church_id IS DISTINCT FROM OLD.church_id
        AND NOT (
          OLD.church_id IS NULL
          AND (
            current_setting('app.claiming_external_church', true) = '1'
            OR current_setting('app.assigning_own_church', true) = '1'
          )
        )
      )
    ) THEN
      RAISE EXCEPTION 'Only a super admin may change profile ownership or church';
    END IF;
  END IF;
  RETURN NEW;
END $$;

COMMIT;
NOTIFY pgrst, 'reload schema';
