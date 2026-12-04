-- 20261203000000_church_admin_onboarding_unlimited_batch.sql
-- Idempotent additive migration:
-- 1. Removes the 500-contact cap from register_members_batch so inviters can register unlimited attendees.
-- 2. Reconciles inviter and church totals.
-- 3. Fixes church admin signup / first-login role assignment (KSW2026) via handle_new_user() + claim_church_admin_role().
-- 4. Adds assign_own_initial_church(p_church_id) so first-time church admins can assign their church from the dashboard pop-up safely past protect_profile_scope.
-- 5. Adds super_admin_assign_church_admin(p_user_id, p_role, p_church_id) for Super Admin -> System Admins role & church assignment.
BEGIN;

-- 1. Unlimited phonebook/contact batch registration (with duplicate phone skip)
CREATE OR REPLACE FUNCTION public.normalize_phone_digits(p_phone text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  v_digits text := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
BEGIN
  IF v_digits = '' THEN
    RETURN '';
  END IF;
  IF length(v_digits) = 12 AND left(v_digits, 3) = '233' THEN
    RETURN '0' || substr(v_digits, 4);
  END IF;
  RETURN v_digits;
END $$;

DROP FUNCTION IF EXISTS public.register_members_batch(uuid, jsonb, uuid);
CREATE OR REPLACE FUNCTION public.register_members_batch(
  p_inviter_id uuid DEFAULT NULL,
  p_contacts jsonb DEFAULT '[]'::jsonb,
  p_church_id uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  chosen_church uuid;
  inviter_name text;
  current_program uuid;
  elem jsonb;
  v_name text;
  v_phone text;
  v_norm_phone text;
  v_new_id uuid;
  v_ids uuid[] := ARRAY[]::uuid[];
  v_skipped_duplicates integer := 0;
  v_batch_key uuid := gen_random_uuid();
BEGIN
  IF p_contacts IS NULL OR jsonb_typeof(p_contacts) <> 'array' THEN
    RAISE EXCEPTION 'Contacts payload must be a JSON array';
  END IF;
  IF jsonb_array_length(p_contacts) < 1 THEN
    RAISE EXCEPTION 'Provide at least 1 contact to register';
  END IF;

  IF p_inviter_id IS NOT NULL THEN
    SELECT i.church_id, i.full_name INTO chosen_church, inviter_name
    FROM public.inviters i
    WHERE i.id = p_inviter_id;
    IF chosen_church IS NULL THEN
      RAISE EXCEPTION 'Select a registered inviter';
    END IF;
  ELSIF p_church_id IS NOT NULL THEN
    SELECT c.id INTO chosen_church FROM public.churches c WHERE c.id = p_church_id;
    IF chosen_church IS NULL THEN
      RAISE EXCEPTION 'Selected church was not found';
    END IF;
    inviter_name := 'Self-Invite';
  ELSE
    chosen_church := NULL;
    inviter_name := 'Self-Invite';
  END IF;

  SELECT id INTO current_program FROM public.programs WHERE is_active LIMIT 1;

  PERFORM set_config('app.suppress_row_attendee_alert', '1', true);

  FOR elem IN SELECT * FROM jsonb_array_elements(p_contacts) LOOP
    v_name := btrim(COALESCE(elem->>'fullName', elem->>'full_name', elem->>'name', ''));
    v_phone := btrim(COALESCE(elem->>'phone', elem->>'tel', ''));

    IF length(v_name) NOT BETWEEN 1 AND 200 OR length(v_phone) NOT BETWEEN 3 AND 50 THEN
      RAISE EXCEPTION 'Each imported contact must include a valid name and phone number';
    END IF;

    v_norm_phone := public.normalize_phone_digits(v_phone);
    IF v_norm_phone <> '' AND EXISTS (
      SELECT 1 FROM public.members m
      WHERE public.normalize_phone_digits(m.phone) = v_norm_phone
        AND (current_program IS NULL OR m.program_id IS NULL OR m.program_id = current_program)
    ) THEN
      v_skipped_duplicates := v_skipped_duplicates + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.members (
      full_name, phone, email, occupation, location, date_of_birth,
      inviter_id, church_id, program_id, category
    )
    VALUES (
      v_name, v_phone, NULL, NULL, NULL, NULL,
      p_inviter_id, chosen_church, current_program, 'general'
    )
    RETURNING id INTO v_new_id;

    v_ids := array_append(v_ids, v_new_id);
  END LOOP;

  IF chosen_church IS NOT NULL
     AND array_length(v_ids, 1) > 0
     AND to_regclass('public.church_email_alerts') IS NOT NULL THEN
    INSERT INTO public.church_email_alerts (event_key, kind, church_id, recipient_user_id, recipient_email, payload)
    SELECT 'church-alert:attendee_registered:batch:' || v_batch_key || ':' || u.id,
      'attendee_registered', chosen_church, u.id, u.email,
      jsonb_strip_nulls(jsonb_build_object(
        'churchName', c.name,
        'adminName', COALESCE(NULLIF(btrim(COALESCE(p.full_name, '')), ''), 'Administrator'),
        'inviterName', COALESCE(NULLIF(btrim(COALESCE(inviter_name, '')), ''), 'Self-Invite'),
        'attendeeCount', array_length(v_ids, 1)
      ))
    FROM auth.users u
    JOIN public.churches c ON c.id = chosen_church
    LEFT JOIN public.profiles p ON p.user_id = u.id
    WHERE u.email_confirmed_at IS NOT NULL
      AND u.email IS NOT NULL
      AND (
        EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'super_admin')
        OR (
          p.church_id = chosen_church
          AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'church_admin')
        )
      )
    ON CONFLICT (event_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'insertedCount', COALESCE(array_length(v_ids, 1), 0),
    'skippedDuplicatesCount', v_skipped_duplicates,
    'memberIds', to_jsonb(v_ids),
    'churchId', chosen_church,
    'inviterId', p_inviter_id
  );
END $$;
REVOKE ALL ON FUNCTION public.register_members_batch(uuid, jsonb, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_members_batch(uuid, jsonb, uuid) TO anon, authenticated, service_role;

-- 2. Reconcile inviter and church totals
UPDATE public.inviters i
SET invite_count = (SELECT count(*) FROM public.members m WHERE m.inviter_id = i.id),
    confirmed_count = (SELECT count(*) FROM public.members m WHERE m.inviter_id = i.id AND m.confirmed);

UPDATE public.churches c
SET confirmed = (SELECT count(*) FROM public.members m WHERE m.church_id = c.id AND m.confirmed);

-- 3. Auth signup trigger: grant church_admin role when valid admin registration code (KSW2026) is supplied
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin_code text := btrim(COALESCE(NEW.raw_user_meta_data->>'admin_auth_code', ''));
  v_full_name text := COALESCE(NEW.raw_user_meta_data->>'full_name', '');
  v_username text := COALESCE(NULLIF(btrim(COALESCE(NEW.raw_user_meta_data->>'username', '')), ''), NEW.id::text);
  v_phone text := NULLIF(btrim(COALESCE(NEW.raw_user_meta_data->>'phone', '')), '');
BEGIN
  INSERT INTO public.profiles (user_id, full_name, username, email, phone)
  VALUES (NEW.id, v_full_name, v_username, COALESCE(NEW.email, ''), v_phone)
  ON CONFLICT (user_id) DO UPDATE
  SET phone = COALESCE(NULLIF(btrim(public.profiles.phone), ''), EXCLUDED.phone);

  IF v_admin_code = 'KSW2026' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'church_admin')
    ON CONFLICT (user_id, role) DO NOTHING;

    INSERT INTO public.audit_logs (user_id, action, target_type, target_id, details)
    VALUES (NEW.id, 'CHURCH_ADMIN_REGISTERED', 'profile', NEW.id::text, 'Registered church admin account');
  END IF;

  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. Claim church_admin role on login for newly registered admins whose role was not yet created
DROP FUNCTION IF EXISTS public.claim_church_admin_role(text);
DROP FUNCTION IF EXISTS public.claim_church_admin_role(text, text);
CREATE OR REPLACE FUNCTION public.claim_church_admin_role(p_auth_code text DEFAULT NULL, p_phone text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_meta jsonb;
  v_meta_code text;
  v_submitted_code text := btrim(COALESCE(p_auth_code, ''));
  v_phone text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT email, COALESCE(raw_user_meta_data, '{}'::jsonb)
  INTO v_email, v_meta
  FROM auth.users
  WHERE id = v_uid;

  v_phone := COALESCE(NULLIF(btrim(COALESCE(p_phone, '')), ''), NULLIF(btrim(COALESCE(v_meta->>'phone', '')), ''));

  INSERT INTO public.profiles (user_id, full_name, username, email, phone)
  VALUES (
    v_uid,
    COALESCE(v_meta->>'full_name', ''),
    COALESCE(NULLIF(btrim(COALESCE(v_meta->>'username', '')), ''), v_uid::text),
    COALESCE(v_email, ''),
    v_phone
  )
  ON CONFLICT (user_id) DO UPDATE
  SET phone = COALESCE(NULLIF(btrim(public.profiles.phone), ''), EXCLUDED.phone);

  IF public.has_role(v_uid, 'super_admin') OR public.has_role(v_uid, 'church_admin') THEN
    RETURN true;
  END IF;

  v_meta_code := btrim(COALESCE(v_meta->>'admin_auth_code', ''));
  IF v_meta_code <> 'KSW2026' AND v_submitted_code <> 'KSW2026' THEN
    RETURN false;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_uid, 'church_admin')
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.audit_logs (user_id, action, target_type, target_id, details)
  VALUES (v_uid, 'CHURCH_ADMIN_ROLE_CLAIMED', 'profile', v_uid::text, 'Activated church_admin role on login');

  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.claim_church_admin_role(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_church_admin_role(text, text) TO authenticated, service_role;

-- 5. First-login Church Self-Assignment Pop-Up RPC (only allowed when profile.church_id IS NULL)
DROP FUNCTION IF EXISTS public.assign_own_initial_church(uuid);
CREATE OR REPLACE FUNCTION public.assign_own_initial_church(p_church_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_meta jsonb;
  v_church_name text;
  v_existing_church uuid;
  v_saved_id uuid;
  v_saved_church uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_role(v_uid, 'church_admin') AND NOT public.has_role(v_uid, 'super_admin') THEN
    RAISE EXCEPTION 'Church administrator rights required';
  END IF;

  IF p_church_id IS NULL THEN
    RAISE EXCEPTION 'Select a church to assign';
  END IF;

  SELECT name INTO v_church_name FROM public.churches WHERE id = p_church_id;
  IF v_church_name IS NULL THEN
    RAISE EXCEPTION 'Selected church was not found';
  END IF;

  SELECT email, COALESCE(raw_user_meta_data, '{}'::jsonb)
  INTO v_email, v_meta
  FROM auth.users
  WHERE id = v_uid;

  INSERT INTO public.profiles (user_id, full_name, username, email, phone)
  VALUES (
    v_uid,
    COALESCE(v_meta->>'full_name', ''),
    COALESCE(NULLIF(btrim(COALESCE(v_meta->>'username', '')), ''), v_uid::text),
    COALESCE(v_email, ''),
    NULLIF(btrim(COALESCE(v_meta->>'phone', '')), '')
  )
  ON CONFLICT (user_id) DO NOTHING;

  SELECT church_id INTO v_existing_church FROM public.profiles WHERE user_id = v_uid;
  IF v_existing_church IS NOT NULL AND v_existing_church <> p_church_id THEN
    RAISE EXCEPTION 'Your account is already assigned to a church. Ask a Super Admin to reassign it.';
  END IF;

  PERFORM set_config('app.claiming_external_church', '1', true);

  UPDATE public.profiles
  SET church_id = p_church_id
  WHERE user_id = v_uid
  RETURNING id, church_id INTO v_saved_id, v_saved_church;

  IF v_saved_id IS NULL OR v_saved_church IS DISTINCT FROM p_church_id THEN
    RAISE EXCEPTION 'Could not save initial church assignment';
  END IF;

  INSERT INTO public.audit_logs (user_id, action, target_type, target_id, details)
  VALUES (v_uid, 'CHURCH_ADMIN_SELF_ASSIGNED_CHURCH', 'church', p_church_id::text, 'Self-assigned church: ' || v_church_name);

  RETURN jsonb_build_object(
    'id', v_saved_id,
    'user_id', v_uid,
    'church_id', v_saved_church,
    'church_name', v_church_name
  );
END $$;
REVOKE ALL ON FUNCTION public.assign_own_initial_church(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_own_initial_church(uuid) TO authenticated, service_role;

-- 6. Super Admin System Admins: assign administrator as church_admin (and optionally set church_id)
DROP FUNCTION IF EXISTS public.super_admin_assign_church_admin(uuid, public.app_role, uuid);
CREATE OR REPLACE FUNCTION public.super_admin_assign_church_admin(
  p_user_id uuid,
  p_role public.app_role DEFAULT 'church_admin',
  p_church_id uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_saved_id uuid;
  v_saved_church uuid;
BEGIN
  IF v_actor IS NULL OR NOT public.has_role(v_actor, 'super_admin') THEN
    RAISE EXCEPTION 'Super admin access required';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Administrator user ID is required';
  END IF;

  IF p_church_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.churches WHERE id = p_church_id) THEN
      RAISE EXCEPTION 'Selected church was not found';
    END IF;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (p_user_id, p_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  IF p_church_id IS NOT NULL THEN
    UPDATE public.profiles
    SET church_id = p_church_id
    WHERE user_id = p_user_id
    RETURNING id, church_id INTO v_saved_id, v_saved_church;

    IF v_saved_id IS NULL OR v_saved_church IS DISTINCT FROM p_church_id THEN
      RAISE EXCEPTION 'Could not save church assignment for administrator';
    END IF;
  ELSE
    SELECT id, church_id INTO v_saved_id, v_saved_church
    FROM public.profiles
    WHERE user_id = p_user_id;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, target_type, target_id, details)
  VALUES (
    v_actor,
    'ADMIN_ROLE_CHURCH_ASSIGNED',
    'profile',
    p_user_id::text,
    'Assigned role ' || p_role::text || COALESCE(' and church ' || p_church_id::text, '')
  );

  RETURN jsonb_build_object(
    'id', v_saved_id,
    'user_id', p_user_id,
    'role', p_role::text,
    'church_id', v_saved_church
  );
END $$;
REVOKE ALL ON FUNCTION public.super_admin_assign_church_admin(uuid, public.app_role, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_assign_church_admin(uuid, public.app_role, uuid) TO authenticated, service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
