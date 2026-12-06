-- Online attendance registration, KSW access-code verification, and multi-platform stream tracking
BEGIN;

CREATE TABLE IF NOT EXISTS public.online_registrants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL,
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 2 AND 200),
  email text NOT NULL CHECK (length(btrim(email)) BETWEEN 3 AND 254),
  phone text NOT NULL CHECK (length(btrim(phone)) BETWEEN 3 AND 50),
  residential_address text NOT NULL CHECK (length(btrim(residential_address)) BETWEEN 3 AND 500),
  latitude double precision,
  longitude double precision,
  place_id text,
  social_platform text NOT NULL CHECK (length(btrim(social_platform)) BETWEEN 2 AND 60),
  social_handle text NOT NULL CHECK (length(btrim(social_handle)) BETWEEN 1 AND 120),
  preferred_stream_platform text NOT NULL DEFAULT 'Website',
  prayer_expectation text,
  access_code text NOT NULL UNIQUE CHECK (access_code ~ '^KSW[0-9]{4}$'),
  confirmed boolean NOT NULL DEFAULT true,
  attended boolean NOT NULL DEFAULT false,
  connected_at timestamptz,
  last_seen_at timestamptz,
  connected_platform text,
  connection_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS online_registrants_created_idx ON public.online_registrants(created_at DESC);
CREATE INDEX IF NOT EXISTS online_registrants_program_idx ON public.online_registrants(program_id);
CREATE INDEX IF NOT EXISTS online_registrants_attended_idx ON public.online_registrants(attended);
CREATE INDEX IF NOT EXISTS online_registrants_email_idx ON public.online_registrants((lower(btrim(email))));

ALTER TABLE public.online_registrants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.online_registrants FROM anon, authenticated;
GRANT ALL ON public.online_registrants TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.online_registrants TO authenticated;

DROP POLICY IF EXISTS "Super admin manages online registrants" ON public.online_registrants;
CREATE POLICY "Super admin manages online registrants" ON public.online_registrants
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP TRIGGER IF EXISTS update_online_registrants_updated_at ON public.online_registrants;
CREATE TRIGGER update_online_registrants_updated_at
  BEFORE UPDATE ON public.online_registrants
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Enhance live_participants with platform attribution & online registrant check-in links
ALTER TABLE public.live_participants ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'Website';
ALTER TABLE public.live_participants ADD COLUMN IF NOT EXISTS social_platform text;
ALTER TABLE public.live_participants ADD COLUMN IF NOT EXISTS social_handle text;
ALTER TABLE public.live_participants ADD COLUMN IF NOT EXISTS access_code text;
ALTER TABLE public.live_participants ADD COLUMN IF NOT EXISTS online_registrant_id uuid REFERENCES public.online_registrants(id) ON DELETE SET NULL;
ALTER TABLE public.live_participants ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'stream_code';
ALTER TABLE public.live_participants ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE public.live_participants ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.live_participants ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

UPDATE public.live_participants
SET created_at = joined_at
WHERE created_at IS NULL;

CREATE INDEX IF NOT EXISTS live_participants_platform_idx ON public.live_participants(platform);
CREATE INDEX IF NOT EXISTS live_participants_registrant_idx ON public.live_participants(online_registrant_id);
CREATE UNIQUE INDEX IF NOT EXISTS live_participants_viewer_unique ON public.live_participants(viewer_key);

-- Safe public online registration RPC: forces confirmed = true and generates collision-free KSWXXXX code
DROP FUNCTION IF EXISTS public.register_online_participant(text, text, text, text, text, text, double precision, double precision, text, text, text);
CREATE OR REPLACE FUNCTION public.register_online_participant(
  p_full_name text,
  p_email text,
  p_phone text,
  p_residential_address text,
  p_social_platform text,
  p_social_handle text,
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_place_id text DEFAULT NULL,
  p_preferred_stream_platform text DEFAULT 'Website',
  p_prayer_expectation text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := btrim(COALESCE(p_full_name, ''));
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_phone text := btrim(COALESCE(p_phone, ''));
  v_address text := btrim(COALESCE(p_residential_address, ''));
  v_social_platform text := btrim(COALESCE(p_social_platform, ''));
  v_social_handle text := btrim(COALESCE(p_social_handle, ''));
  v_stream_platform text := COALESCE(NULLIF(btrim(COALESCE(p_preferred_stream_platform, '')), ''), 'Website');
  v_prayer text := NULLIF(btrim(COALESCE(p_prayer_expectation, '')), '');
  v_program_id uuid;
  v_code text;
  v_attempts integer := 0;
  v_row public.online_registrants%ROWTYPE;
BEGIN
  IF length(v_name) NOT BETWEEN 2 AND 200 THEN
    RAISE EXCEPTION 'Full name is required (2 to 200 characters)';
  END IF;

  IF v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' OR length(v_email) > 254 THEN
    RAISE EXCEPTION 'A valid email address is required';
  END IF;

  IF length(regexp_replace(v_phone, '\D', '', 'g')) < 7 OR length(v_phone) > 50 THEN
    RAISE EXCEPTION 'A valid contact phone number is required';
  END IF;

  IF length(v_address) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'Residential address is required';
  END IF;

  IF length(v_social_platform) NOT BETWEEN 2 AND 60 OR length(v_social_handle) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Active social media platform and handle are required';
  END IF;

  SELECT id INTO v_program_id FROM public.programs WHERE is_active LIMIT 1;

  LOOP
    v_attempts := v_attempts + 1;
    v_code := 'KSW' || lpad((floor(random() * 10000))::integer::text, 4, '0');
    BEGIN
      INSERT INTO public.online_registrants (
        program_id,
        full_name,
        email,
        phone,
        residential_address,
        latitude,
        longitude,
        place_id,
        social_platform,
        social_handle,
        preferred_stream_platform,
        prayer_expectation,
        access_code,
        confirmed,
        attended
      )
      VALUES (
        v_program_id,
        v_name,
        v_email,
        v_phone,
        v_address,
        p_latitude,
        p_longitude,
        NULLIF(btrim(COALESCE(p_place_id, '')), ''),
        v_social_platform,
        v_social_handle,
        v_stream_platform,
        v_prayer,
        v_code,
        true,
        false
      )
      RETURNING * INTO v_row;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempts >= 25 THEN
        RAISE EXCEPTION 'Could not allocate a unique KSW access code. Please try again.';
      END IF;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'full_name', v_row.full_name,
    'email', v_row.email,
    'phone', v_row.phone,
    'residential_address', v_row.residential_address,
    'latitude', v_row.latitude,
    'longitude', v_row.longitude,
    'social_platform', v_row.social_platform,
    'social_handle', v_row.social_handle,
    'preferred_stream_platform', v_row.preferred_stream_platform,
    'access_code', v_row.access_code,
    'confirmed', v_row.confirmed,
    'created_at', v_row.created_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.register_online_participant(text, text, text, text, text, text, double precision, double precision, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_online_participant(text, text, text, text, text, text, double precision, double precision, text, text, text) TO anon, authenticated, service_role;

-- Live access-code verification & attendance check-in RPC
DROP FUNCTION IF EXISTS public.verify_online_access_code(text, text, text, text);
CREATE OR REPLACE FUNCTION public.verify_online_access_code(
  p_access_code text,
  p_viewer_key text DEFAULT NULL,
  p_platform text DEFAULT 'Website',
  p_location text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text := upper(regexp_replace(btrim(COALESCE(p_access_code, '')), '\s+', '', 'g'));
  v_platform text := COALESCE(NULLIF(btrim(COALESCE(p_platform, '')), ''), 'Website');
  v_viewer_key text;
  v_reg public.online_registrants%ROWTYPE;
  v_location text;
  v_contact text;
  v_program_id uuid;
BEGIN
  IF v_code ~ '^[0-9]{4}$' THEN
    v_code := 'KSW' || v_code;
  END IF;

  IF v_code !~ '^KSW[0-9]{4}$' THEN
    RAISE EXCEPTION 'Please enter a valid 4-digit KSW access code (e.g. KSW1234).';
  END IF;

  SELECT * INTO v_reg
  FROM public.online_registrants
  WHERE access_code = v_code
  LIMIT 1;

  IF v_reg.id IS NULL THEN
    RAISE EXCEPTION 'Access code % was not found. Please check your confirmation email or register for Online Attendance.', v_code;
  END IF;

  UPDATE public.online_registrants
  SET
    confirmed = true,
    attended = true,
    connected_at = COALESCE(connected_at, now()),
    last_seen_at = now(),
    connected_platform = v_platform,
    connection_count = COALESCE(connection_count, 0) + 1,
    updated_at = now()
  WHERE id = v_reg.id
  RETURNING * INTO v_reg;

  SELECT id INTO v_program_id FROM public.programs WHERE is_active LIMIT 1;
  v_viewer_key := COALESCE(NULLIF(btrim(COALESCE(p_viewer_key, '')), ''), 'ksw:' || v_reg.access_code);
  v_location := COALESCE(NULLIF(btrim(COALESCE(p_location, '')), ''), v_reg.residential_address);
  v_contact := COALESCE(NULLIF(v_reg.phone, ''), v_reg.email);

  INSERT INTO public.live_participants (
    viewer_key,
    name,
    contact,
    location,
    program_id,
    platform,
    social_platform,
    social_handle,
    access_code,
    online_registrant_id,
    source_type,
    joined_at,
    last_seen_at,
    created_at
  )
  VALUES (
    v_viewer_key,
    v_reg.full_name,
    v_contact,
    v_location,
    COALESCE(v_reg.program_id, v_program_id),
    v_platform,
    v_reg.social_platform,
    v_reg.social_handle,
    v_reg.access_code,
    v_reg.id,
    'stream_code',
    now(),
    now(),
    now()
  )
  ON CONFLICT (viewer_key) DO UPDATE SET
    name = EXCLUDED.name,
    contact = EXCLUDED.contact,
    location = COALESCE(NULLIF(EXCLUDED.location, ''), public.live_participants.location),
    program_id = COALESCE(EXCLUDED.program_id, public.live_participants.program_id),
    platform = EXCLUDED.platform,
    social_platform = EXCLUDED.social_platform,
    social_handle = EXCLUDED.social_handle,
    access_code = EXCLUDED.access_code,
    online_registrant_id = EXCLUDED.online_registrant_id,
    source_type = 'stream_code',
    last_seen_at = now();

  RETURN jsonb_build_object(
    'id', v_reg.id,
    'full_name', v_reg.full_name,
    'email', v_reg.email,
    'phone', v_reg.phone,
    'residential_address', v_reg.residential_address,
    'social_platform', v_reg.social_platform,
    'social_handle', v_reg.social_handle,
    'preferred_stream_platform', v_reg.preferred_stream_platform,
    'connected_platform', v_platform,
    'access_code', v_reg.access_code,
    'confirmed', true,
    'attended', true,
    'connected_at', v_reg.connected_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.verify_online_access_code(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_online_access_code(text, text, text, text) TO anon, authenticated, service_role;

-- Record cross-platform streaming participants (Instagram, YouTube, TikTok, Telegram, Facebook, Website)
DROP FUNCTION IF EXISTS public.record_platform_stream_participant(text, text, text, text, text, text, text, text, text);
CREATE OR REPLACE FUNCTION public.record_platform_stream_participant(
  p_name text,
  p_platform text DEFAULT 'Website',
  p_contact text DEFAULT NULL,
  p_social_handle text DEFAULT NULL,
  p_location text DEFAULT NULL,
  p_viewer_key text DEFAULT NULL,
  p_access_code text DEFAULT NULL,
  p_source_type text DEFAULT 'platform_link',
  p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := btrim(COALESCE(p_name, ''));
  v_platform text := COALESCE(NULLIF(btrim(COALESCE(p_platform, '')), ''), 'Website');
  v_source text := CASE
    WHEN p_source_type IN ('stream_code', 'platform_link', 'admin_manual') THEN p_source_type
    ELSE 'platform_link'
  END;
  v_viewer_key text := COALESCE(NULLIF(btrim(COALESCE(p_viewer_key, '')), ''), 'plat:' || gen_random_uuid()::text);
  v_code text := NULLIF(upper(regexp_replace(btrim(COALESCE(p_access_code, '')), '\s+', '', 'g')), '');
  v_reg_id uuid := NULL;
  v_program_id uuid;
  v_participant_id uuid;
BEGIN
  IF length(v_name) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Participant name is required (1 to 200 characters)';
  END IF;

  IF v_source = 'admin_manual' AND NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Super admin privileges required for manual participant entry';
  END IF;

  SELECT id INTO v_program_id FROM public.programs WHERE is_active LIMIT 1;

  IF v_code IS NOT NULL THEN
    SELECT id INTO v_reg_id FROM public.online_registrants WHERE access_code = v_code LIMIT 1;
    IF v_reg_id IS NOT NULL THEN
      UPDATE public.online_registrants
      SET
        confirmed = true,
        attended = true,
        connected_at = COALESCE(connected_at, now()),
        last_seen_at = now(),
        connected_platform = v_platform,
        connection_count = COALESCE(connection_count, 0) + 1,
        updated_at = now()
      WHERE id = v_reg_id;
    END IF;
  END IF;

  INSERT INTO public.live_participants (
    viewer_key,
    name,
    contact,
    location,
    program_id,
    platform,
    social_platform,
    social_handle,
    access_code,
    online_registrant_id,
    source_type,
    notes,
    joined_at,
    last_seen_at,
    created_at
  )
  VALUES (
    v_viewer_key,
    v_name,
    NULLIF(btrim(COALESCE(p_contact, '')), ''),
    NULLIF(btrim(COALESCE(p_location, '')), ''),
    v_program_id,
    v_platform,
    v_platform,
    NULLIF(btrim(COALESCE(p_social_handle, '')), ''),
    v_code,
    v_reg_id,
    v_source,
    NULLIF(btrim(COALESCE(p_notes, '')), ''),
    now(),
    now(),
    now()
  )
  ON CONFLICT (viewer_key) DO UPDATE SET
    name = EXCLUDED.name,
    contact = COALESCE(EXCLUDED.contact, public.live_participants.contact),
    location = COALESCE(EXCLUDED.location, public.live_participants.location),
    platform = EXCLUDED.platform,
    social_platform = COALESCE(EXCLUDED.social_platform, public.live_participants.social_platform),
    social_handle = COALESCE(EXCLUDED.social_handle, public.live_participants.social_handle),
    access_code = COALESCE(EXCLUDED.access_code, public.live_participants.access_code),
    online_registrant_id = COALESCE(EXCLUDED.online_registrant_id, public.live_participants.online_registrant_id),
    notes = COALESCE(EXCLUDED.notes, public.live_participants.notes),
    last_seen_at = now()
  RETURNING id INTO v_participant_id;

  RETURN v_participant_id;
END;
$$;
REVOKE ALL ON FUNCTION public.record_platform_stream_participant(text, text, text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_platform_stream_participant(text, text, text, text, text, text, text, text, text) TO anon, authenticated, service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
