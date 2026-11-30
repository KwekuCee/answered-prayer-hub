-- 20261129000000_phonebook_batch_and_church_attendee_alerts.sql
-- Idempotent Supabase migration:
-- 1. Adds register_members_batch(p_inviter_id, p_contacts, p_church_id) for phonebook contact list imports (location omitted).
-- 2. Updates public.church_email_alerts to support immediate 'attendee_registered' emails on single & batch member submissions.
-- 3. Adds queue_church_attendee_alert() trigger on public.members targeting verified church_admin users for that church.
BEGIN;

CREATE TABLE IF NOT EXISTS public.church_email_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('inviter_registered', 'attendee_registered', 'daily_attendees')),
  church_id uuid NOT NULL REFERENCES public.churches(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL,
  recipient_email text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'skipped')),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  claim_token uuid,
  provider_id text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

ALTER TABLE public.church_email_alerts DROP CONSTRAINT IF EXISTS church_email_alerts_kind_check;
ALTER TABLE public.church_email_alerts ADD CONSTRAINT church_email_alerts_kind_check
  CHECK (kind IN ('inviter_registered', 'attendee_registered', 'daily_attendees'));

GRANT ALL ON public.church_email_alerts TO service_role;
REVOKE ALL ON public.church_email_alerts FROM anon, authenticated;
ALTER TABLE public.church_email_alerts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS church_email_alerts_pending ON public.church_email_alerts (available_at)
  WHERE status IN ('pending', 'processing');

CREATE OR REPLACE FUNCTION public.queue_church_inviter_alert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.church_email_alerts (event_key, kind, church_id, recipient_user_id, recipient_email, payload)
  SELECT 'church-alert:inviter_registered:' || NEW.id || ':' || p.user_id,
    'inviter_registered', NEW.church_id, p.user_id, u.email,
    jsonb_build_object('churchName', c.name, 'adminName', p.full_name, 'inviterName', NEW.full_name)
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.user_id
  JOIN public.churches c ON c.id = NEW.church_id
  WHERE p.church_id = NEW.church_id
    AND u.email_confirmed_at IS NOT NULL
    AND u.email IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.user_id AND r.role = 'church_admin')
  ON CONFLICT (event_key) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_church_inviter_alert() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS church_inviter_email_after_insert ON public.inviters;
CREATE TRIGGER church_inviter_email_after_insert AFTER INSERT ON public.inviters
FOR EACH ROW EXECUTE FUNCTION public.queue_church_inviter_alert();

CREATE OR REPLACE FUNCTION public.queue_church_attendee_alert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_inviter_id uuid;
  v_church_id uuid;
  v_inviter_name text;
  v_attendee_name text;
BEGIN
  IF current_setting('app.suppress_row_attendee_alert', true) = '1' THEN
    RETURN NEW;
  END IF;

  v_inviter_id := NULLIF(to_jsonb(NEW)->>'inviter_id', '')::uuid;
  v_church_id := NEW.church_id;

  IF v_inviter_id IS NOT NULL THEN
    SELECT i.full_name, COALESCE(v_church_id, i.church_id)
    INTO v_inviter_name, v_church_id
    FROM public.inviters i
    WHERE i.id = v_inviter_id;
  END IF;

  IF v_church_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_attendee_name := COALESCE(NULLIF(btrim(COALESCE(to_jsonb(NEW)->>'full_name', '')), ''), 'New Attendee');

  INSERT INTO public.church_email_alerts (event_key, kind, church_id, recipient_user_id, recipient_email, payload)
  SELECT 'church-alert:attendee_registered:' || NEW.id || ':' || u.id,
    'attendee_registered', v_church_id, u.id, u.email,
    jsonb_strip_nulls(jsonb_build_object(
      'churchName', c.name,
      'adminName', COALESCE(NULLIF(btrim(COALESCE(p.full_name, '')), ''), 'Administrator'),
      'attendeeName', v_attendee_name,
      'inviterName', NULLIF(btrim(COALESCE(v_inviter_name, '')), ''),
      'attendeeCount', 1
    ))
  FROM auth.users u
  JOIN public.churches c ON c.id = v_church_id
  LEFT JOIN public.profiles p ON p.user_id = u.id
  WHERE u.email_confirmed_at IS NOT NULL
    AND u.email IS NOT NULL
    AND (
      EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'super_admin')
      OR (
        p.church_id = v_church_id
        AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'church_admin')
      )
    )
  ON CONFLICT (event_key) DO NOTHING;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_church_attendee_alert() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS church_attendee_email_after_insert ON public.members;
CREATE TRIGGER church_attendee_email_after_insert AFTER INSERT ON public.members
FOR EACH ROW EXECUTE FUNCTION public.queue_church_attendee_alert();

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
  v_new_id uuid;
  v_ids uuid[] := ARRAY[]::uuid[];
  v_batch_key uuid := gen_random_uuid();
BEGIN
  IF p_contacts IS NULL OR jsonb_typeof(p_contacts) <> 'array' THEN
    RAISE EXCEPTION 'Contacts payload must be a JSON array';
  END IF;
  IF jsonb_array_length(p_contacts) < 1 OR jsonb_array_length(p_contacts) > 500 THEN
    RAISE EXCEPTION 'Provide between 1 and 500 contacts per batch';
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
  ELSE
    chosen_church := NULL;
  END IF;

  SELECT id INTO current_program FROM public.programs WHERE is_active LIMIT 1;

  PERFORM set_config('app.suppress_row_attendee_alert', '1', true);

  FOR elem IN SELECT * FROM jsonb_array_elements(p_contacts) LOOP
    v_name := btrim(COALESCE(elem->>'fullName', elem->>'full_name', elem->>'name', ''));
    v_phone := btrim(COALESCE(elem->>'phone', elem->>'tel', ''));

    IF length(v_name) NOT BETWEEN 1 AND 200 OR length(v_phone) NOT BETWEEN 3 AND 50 THEN
      RAISE EXCEPTION 'Each imported contact must include a valid name and phone number';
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
        'inviterName', NULLIF(btrim(COALESCE(inviter_name, '')), ''),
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
    'memberIds', to_jsonb(v_ids),
    'churchId', chosen_church,
    'inviterId', p_inviter_id
  );
END $$;
REVOKE ALL ON FUNCTION public.register_members_batch(uuid, jsonb, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_members_batch(uuid, jsonb, uuid) TO anon, authenticated, service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
