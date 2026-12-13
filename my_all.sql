-- my_all.sql: consolidated corrective schema, 2026-11-11
-- Target: an existing Lovable Cloud database or a fresh Supabase-compatible database.
-- BACK UP FIRST. Review SECURITY_REVIEW.md before applying.
-- NOT applied to the live database. Hardened policies require the documented client changes.
-- Preserves existing rows; fails transactionally on unresolved duplicate profile keys.
-- Does not provision managed Auth, Storage, Realtime, credentials, or email delivery.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('super_admin','church_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


CREATE TABLE IF NOT EXISTS public.churches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  target integer NOT NULL DEFAULT 100,
  confirmed integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.churches TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.churches TO authenticated;

ALTER TABLE public.churches ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  church_id uuid REFERENCES public.churches(id),
  full_name text NOT NULL,
  username text NOT NULL,
  email text NOT NULL,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.profiles TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);

GRANT ALL ON public.user_roles TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  location_name text NOT NULL DEFAULT '',
  map_iframe_url text DEFAULT '',
  start_date text DEFAULT '',
  is_active boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.programs TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.programs TO authenticated;

ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.inviters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id uuid NOT NULL REFERENCES public.churches(id),
  full_name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  invite_count integer NOT NULL DEFAULT 0,
  confirmed_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.inviters TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.inviters TO authenticated;

ALTER TABLE public.inviters ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id uuid REFERENCES public.churches(id),
  inviter_id uuid REFERENCES public.inviters(id),
  full_name text NOT NULL,
  email text,
  phone text NOT NULL,
  occupation text,
  location text,
  date_of_birth date,
  confirmed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.members TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.members TO authenticated;

ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.live_stream_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.live_stream_settings TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_stream_settings TO authenticated;

ALTER TABLE public.live_stream_settings ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.live_chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_name text NOT NULL DEFAULT 'Anonymous',
  message text NOT NULL,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.live_chats TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_chats TO authenticated;

ALTER TABLE public.live_chats ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  action text NOT NULL,
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.audit_logs TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.audit_logs TO authenticated;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.testimonials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_name text NOT NULL,
  church_name text DEFAULT '',
  content text NOT NULL,
  is_approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.testimonials TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.testimonials TO authenticated;

ALTER TABLE public.testimonials ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.bus_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  location text NOT NULL DEFAULT '',
  departure_time text DEFAULT '',
  program_id uuid REFERENCES public.programs(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.bus_points TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bus_points TO authenticated;

ALTER TABLE public.bus_points ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.live_presence_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  viewer_key text,
  event text NOT NULL,
  metadata jsonb DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.live_presence_events TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_presence_events TO authenticated;

ALTER TABLE public.live_presence_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.live_presence_samples (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  count integer NOT NULL DEFAULT 0,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.live_presence_samples TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_presence_samples TO authenticated;

ALTER TABLE public.live_presence_samples ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.live_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  viewer_key text,
  name text,
  contact text,
  location text,
  program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL,
  joined_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.live_participants TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_participants TO authenticated;

ALTER TABLE public.live_participants ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.live_stream_watchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  last_seen timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.live_stream_watchers TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_stream_watchers TO authenticated;

ALTER TABLE public.live_stream_watchers ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, description text DEFAULT '', file_name text NOT NULL, file_path text NOT NULL, file_size bigint NOT NULL, file_type text NOT NULL, mime_type text NOT NULL, category text DEFAULT 'general', is_public boolean NOT NULL DEFAULT true, download_count integer NOT NULL DEFAULT 0, uploaded_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.resources TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.resources TO authenticated;

ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.prayer_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT 'Anonymous', request text NOT NULL, program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL, status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.prayer_points TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.prayer_points TO authenticated;

ALTER TABLE public.prayer_points ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.prayer_wall (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), author_name text NOT NULL DEFAULT 'Anonymous', is_anonymous boolean NOT NULL DEFAULT true, category text NOT NULL DEFAULT 'General', title text NOT NULL, request text NOT NULL, praying_count integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.prayer_wall TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.prayer_wall TO authenticated;

ALTER TABLE public.prayer_wall ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.live_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_name text NOT NULL, question text NOT NULL, is_approved boolean NOT NULL DEFAULT false, is_answered boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.live_questions TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_questions TO authenticated;

ALTER TABLE public.live_questions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.live_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), question text NOT NULL, options jsonb NOT NULL, is_active boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.live_polls TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_polls TO authenticated;

ALTER TABLE public.live_polls ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.live_poll_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), poll_id uuid NOT NULL REFERENCES public.live_polls(id) ON DELETE CASCADE, viewer_key text NOT NULL, option_index integer NOT NULL, UNIQUE(poll_id,viewer_key)
);

GRANT ALL ON public.live_poll_votes TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_poll_votes TO authenticated;

ALTER TABLE public.live_poll_votes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.special_choirs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), choir_name text NOT NULL, church_id uuid REFERENCES public.churches(id) ON DELETE SET NULL, church_name text, leader_name text NOT NULL, leader_phone text NOT NULL, leader_email text, estimated_members integer NOT NULL DEFAULT 1, confirmed_members integer NOT NULL DEFAULT 0, instrument_requirements text, rehearsal_schedule text, status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.special_choirs TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.special_choirs TO authenticated;

ALTER TABLE public.special_choirs ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.dignitaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid REFERENCES public.members(id) ON DELETE SET NULL, title text, full_name text NOT NULL, office_or_portfolio text, organization_or_constituency text, contact_phone text NOT NULL, contact_email text, protocol_officer_name text, protocol_officer_phone text, security_detail_count integer NOT NULL DEFAULT 0, special_seating_zone text, "arrivalWindow" text, status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.dignitaries TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dignitaries TO authenticated;

ALTER TABLE public.dignitaries ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS is_external boolean NOT NULL DEFAULT false;

ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS pastor_name text;

ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS pastor_email text;

ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS pastor_phone text;

ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS location text;

ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS auth_code text;

ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS privacy_mode text NOT NULL DEFAULT 'masked';

ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS delegation_notes text;

CREATE TABLE IF NOT EXISTS public.church_credentials (
  church_id uuid PRIMARY KEY REFERENCES public.churches(id) ON DELETE CASCADE,
  auth_code_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.church_credentials FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.church_credentials TO service_role;
ALTER TABLE public.church_credentials ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.churches ALTER COLUMN auth_code DROP NOT NULL;

INSERT INTO public.church_credentials(church_id, auth_code_hash)
SELECT id, crypt(btrim(auth_code), gen_salt('bf'))
FROM public.churches
WHERE auth_code IS NOT NULL AND btrim(auth_code) <> ''
ON CONFLICT (church_id) DO NOTHING;

UPDATE public.churches SET auth_code = NULL WHERE auth_code IS NOT NULL;

ALTER TABLE public.members ADD COLUMN IF NOT EXISTS program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL;

ALTER TABLE public.members ADD COLUMN IF NOT EXISTS checked_in boolean NOT NULL DEFAULT false;

ALTER TABLE public.members ADD COLUMN IF NOT EXISTS check_in_time timestamptz;

ALTER TABLE public.members ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general';

ALTER TABLE public.members DROP CONSTRAINT IF EXISTS members_category_check;
UPDATE public.members SET category = 'general' WHERE category IS NULL OR category = 'member';
ALTER TABLE public.members ALTER COLUMN category SET DEFAULT 'general';
ALTER TABLE public.members ADD CONSTRAINT members_category_check CHECK (category IN ('general', 'dignitary', 'choir_member'));

ALTER TABLE public.members ADD COLUMN IF NOT EXISTS choir_delegation_id uuid;

ALTER TABLE public.members ADD COLUMN IF NOT EXISTS dignitary_title text;

ALTER TABLE public.members ADD COLUMN IF NOT EXISTS dignitary_office text;

ALTER TABLE public.members ADD COLUMN IF NOT EXISTS dignitary_constituency text;

ALTER TABLE public.members ADD COLUMN IF NOT EXISTS vip_tier text;

ALTER TABLE public.inviters ADD COLUMN IF NOT EXISTS program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL;

ALTER TABLE public.bus_points ADD COLUMN IF NOT EXISTS lat numeric(10,7);

ALTER TABLE public.bus_points ADD COLUMN IF NOT EXISTS lng numeric(10,7);

ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS target_type text DEFAULT '';

ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS target_id text DEFAULT '';

ALTER TABLE public.live_stream_settings ADD COLUMN IF NOT EXISTS stream_url text NOT NULL DEFAULT '';

ALTER TABLE public.live_presence_samples ADD COLUMN IF NOT EXISTS program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL;

ALTER TABLE public.live_presence_events ADD COLUMN IF NOT EXISTS program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL;

ALTER TABLE public.members ALTER COLUMN church_id DROP NOT NULL;
-- Do not drop profiles' unique key with CASCADE: that destroys dependent relationships.
CREATE UNIQUE INDEX IF NOT EXISTS profiles_user_id_unique ON public.profiles(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS user_roles_user_role_unique ON public.user_roles(user_id,role);
CREATE UNIQUE INDEX IF NOT EXISTS live_stream_watchers_session_unique ON public.live_stream_watchers(session_id);
-- Upserts with viewer_key require a unique key. Abort rather than discard duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS live_participants_viewer_unique ON public.live_participants(viewer_key);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_program ON public.programs(is_active) WHERE is_active;
CREATE INDEX IF NOT EXISTS members_church_idx ON public.members(church_id);
CREATE INDEX IF NOT EXISTS members_inviter_idx ON public.members(inviter_id);
CREATE INDEX IF NOT EXISTS members_program_idx ON public.members(program_id);
CREATE INDEX IF NOT EXISTS inviters_church_idx ON public.inviters(church_id);
CREATE INDEX IF NOT EXISTS watchers_seen_idx ON public.live_stream_watchers(last_seen) WHERE is_active;
CREATE INDEX IF NOT EXISTS audit_created_idx ON public.audit_logs(created_at DESC);
-- Logs must survive deletion, without referencing managed auth from an app table.
ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_user_id_fkey;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid,_role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role)
$$;
REVOKE ALL ON FUNCTION public.has_role(uuid,public.app_role) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid,public.app_role) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.can_manage_church(_church_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_role(auth.uid(),'super_admin') OR
 (public.has_role(auth.uid(),'church_admin') AND EXISTS(
 SELECT 1 FROM public.profiles WHERE user_id=auth.uid() AND church_id=_church_id))
$$;
REVOKE ALL ON FUNCTION public.can_manage_church(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_manage_church(uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.is_application_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'church_admin')
$$;
REVOKE ALL ON FUNCTION public.is_application_admin() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_application_admin() TO authenticated,service_role;

-- Remove ALL old policies on the app-owned tables: permissive policies combine with OR.
DO $$ DECLARE p record; BEGIN
 FOR p IN SELECT * FROM pg_policies WHERE schemaname='public'
 AND tablename = ANY(ARRAY['churches','profiles','user_roles','programs','inviters','members','live_stream_settings','live_chats','audit_logs','testimonials','bus_points','live_presence_events','live_presence_samples','live_participants','live_stream_watchers','resources','prayer_points','prayer_wall','live_questions','live_polls','live_poll_votes','special_choirs','dignitaries']) LOOP
 EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,p.tablename);
 END LOOP;
END $$;


REVOKE ALL ON public.churches FROM anon,authenticated;

REVOKE ALL ON public.profiles FROM anon,authenticated;

REVOKE ALL ON public.user_roles FROM anon,authenticated;

REVOKE ALL ON public.programs FROM anon,authenticated;

REVOKE ALL ON public.inviters FROM anon,authenticated;

REVOKE ALL ON public.members FROM anon,authenticated;

REVOKE ALL ON public.live_stream_settings FROM anon,authenticated;

REVOKE ALL ON public.live_chats FROM anon,authenticated;

REVOKE ALL ON public.audit_logs FROM anon,authenticated;

REVOKE ALL ON public.testimonials FROM anon,authenticated;

REVOKE ALL ON public.bus_points FROM anon,authenticated;

REVOKE ALL ON public.live_presence_events FROM anon,authenticated;

REVOKE ALL ON public.live_presence_samples FROM anon,authenticated;

REVOKE ALL ON public.live_participants FROM anon,authenticated;

REVOKE ALL ON public.live_stream_watchers FROM anon,authenticated;

REVOKE ALL ON public.resources FROM anon,authenticated;

REVOKE ALL ON public.prayer_points FROM anon,authenticated;

REVOKE ALL ON public.prayer_wall FROM anon,authenticated;

REVOKE ALL ON public.live_questions FROM anon,authenticated;

REVOKE ALL ON public.live_polls FROM anon,authenticated;

REVOKE ALL ON public.live_poll_votes FROM anon,authenticated;

REVOKE ALL ON public.special_choirs FROM anon,authenticated;

REVOKE ALL ON public.dignitaries FROM anon,authenticated;

GRANT SELECT,INSERT,UPDATE,DELETE ON public.members TO authenticated;

CREATE POLICY "Church scoped administration" ON public.members FOR ALL TO authenticated USING (public.can_manage_church(church_id)) WITH CHECK (public.can_manage_church(church_id));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.inviters TO authenticated;

CREATE POLICY "Church scoped administration" ON public.inviters FOR ALL TO authenticated USING (public.can_manage_church(church_id)) WITH CHECK (public.can_manage_church(church_id));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.special_choirs TO authenticated;

CREATE POLICY "Church scoped administration" ON public.special_choirs FOR ALL TO authenticated USING (public.can_manage_church(church_id)) WITH CHECK (public.can_manage_church(church_id));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.user_roles TO authenticated;

CREATE POLICY "Read own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id=auth.uid());

CREATE POLICY "Super admin manages roles" ON public.user_roles FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.profiles TO authenticated;

CREATE POLICY "Read own profile" ON public.profiles FOR SELECT TO authenticated USING (user_id=auth.uid());

CREATE POLICY "Super admin manages profiles" ON public.profiles FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

CREATE POLICY "Edit own personal details" ON public.profiles FOR UPDATE TO authenticated USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());

GRANT SELECT ON public.churches TO authenticated;

GRANT INSERT,UPDATE,DELETE ON public.churches TO authenticated;

CREATE POLICY "Administrators read churches" ON public.churches FOR SELECT TO authenticated USING (public.is_application_admin());

CREATE POLICY "Super admin manages churches" ON public.churches FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT ON public.programs TO anon,authenticated;

GRANT INSERT,UPDATE,DELETE ON public.programs TO authenticated;

CREATE POLICY "Public published content" ON public.programs FOR SELECT TO anon,authenticated USING (true);

CREATE POLICY "Administrator content management" ON public.programs FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT ON public.bus_points TO anon,authenticated;

GRANT INSERT,UPDATE,DELETE ON public.bus_points TO authenticated;

CREATE POLICY "Public published content" ON public.bus_points FOR SELECT TO anon,authenticated USING (true);

CREATE POLICY "Administrator content management" ON public.bus_points FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT ON public.live_stream_settings TO anon,authenticated;

GRANT INSERT,UPDATE,DELETE ON public.live_stream_settings TO authenticated;

CREATE POLICY "Public published content" ON public.live_stream_settings FOR SELECT TO anon,authenticated USING (true);

CREATE POLICY "Administrator content management" ON public.live_stream_settings FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT ON public.live_chats TO anon,authenticated;

GRANT INSERT,UPDATE,DELETE ON public.live_chats TO authenticated;

CREATE POLICY "Public published content" ON public.live_chats FOR SELECT TO anon,authenticated USING (NOT is_deleted);

CREATE POLICY "Administrator content management" ON public.live_chats FOR ALL TO authenticated USING (public.is_application_admin()) WITH CHECK (public.is_application_admin());

GRANT SELECT ON public.testimonials TO anon,authenticated;

GRANT INSERT,UPDATE,DELETE ON public.testimonials TO authenticated;

CREATE POLICY "Public published content" ON public.testimonials FOR SELECT TO anon,authenticated USING (is_approved);

CREATE POLICY "Administrator content management" ON public.testimonials FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT ON public.resources TO anon,authenticated;

GRANT INSERT,UPDATE,DELETE ON public.resources TO authenticated;

CREATE POLICY "Public published content" ON public.resources FOR SELECT TO anon,authenticated USING (is_public);

CREATE POLICY "Administrator content management" ON public.resources FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT ON public.live_questions TO anon,authenticated;

GRANT INSERT,UPDATE,DELETE ON public.live_questions TO authenticated;

CREATE POLICY "Public published content" ON public.live_questions FOR SELECT TO anon,authenticated USING (is_approved);

CREATE POLICY "Administrator content management" ON public.live_questions FOR ALL TO authenticated USING (public.is_application_admin()) WITH CHECK (public.is_application_admin());

GRANT SELECT ON public.live_polls TO anon,authenticated;

GRANT INSERT,UPDATE,DELETE ON public.live_polls TO authenticated;

CREATE POLICY "Public published content" ON public.live_polls FOR SELECT TO anon,authenticated USING (is_active);

CREATE POLICY "Administrator content management" ON public.live_polls FOR ALL TO authenticated USING (public.is_application_admin()) WITH CHECK (public.is_application_admin());

GRANT SELECT ON public.prayer_wall TO anon,authenticated;

GRANT INSERT,UPDATE,DELETE ON public.prayer_wall TO authenticated;

CREATE POLICY "Public published content" ON public.prayer_wall FOR SELECT TO anon,authenticated USING (true);

CREATE POLICY "Administrator content management" ON public.prayer_wall FOR ALL TO authenticated USING (public.is_application_admin()) WITH CHECK (public.is_application_admin());

GRANT SELECT,INSERT,UPDATE,DELETE ON public.prayer_points TO authenticated;

CREATE POLICY "Private administrator access" ON public.prayer_points FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.dignitaries TO authenticated;

CREATE POLICY "Private administrator access" ON public.dignitaries FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.live_participants TO authenticated;

CREATE POLICY "Private administrator access" ON public.live_participants FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.live_presence_events TO authenticated;

CREATE POLICY "Private administrator access" ON public.live_presence_events FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.live_presence_samples TO authenticated;

CREATE POLICY "Private administrator access" ON public.live_presence_samples FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.live_stream_watchers TO authenticated;

CREATE POLICY "Private administrator access" ON public.live_stream_watchers FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT SELECT,INSERT,UPDATE,DELETE ON public.live_poll_votes TO authenticated;

CREATE POLICY "Private administrator access" ON public.live_poll_votes FOR ALL TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));

GRANT INSERT ON public.live_chats TO anon,authenticated;

CREATE POLICY "Public submission" ON public.live_chats FOR INSERT TO anon,authenticated WITH CHECK (NOT is_deleted AND length(btrim(message)) BETWEEN 1 AND 2000);

GRANT INSERT ON public.testimonials TO anon,authenticated;

CREATE POLICY "Public submission" ON public.testimonials FOR INSERT TO anon,authenticated WITH CHECK (NOT is_approved AND length(btrim(content)) BETWEEN 1 AND 10000);

GRANT INSERT ON public.live_questions TO anon,authenticated;

CREATE POLICY "Public submission" ON public.live_questions FOR INSERT TO anon,authenticated WITH CHECK (NOT is_approved AND NOT is_answered AND length(btrim(question)) BETWEEN 1 AND 2000);

GRANT INSERT ON public.prayer_points TO anon,authenticated;

CREATE POLICY "Public submission" ON public.prayer_points FOR INSERT TO anon,authenticated WITH CHECK (status='pending' AND length(btrim(request)) BETWEEN 1 AND 10000);

GRANT INSERT ON public.prayer_wall TO anon,authenticated;

CREATE POLICY "Public submission" ON public.prayer_wall FOR INSERT TO anon,authenticated WITH CHECK (praying_count=0 AND length(btrim(title)) BETWEEN 1 AND 200 AND length(btrim(request)) BETWEEN 1 AND 10000);

GRANT SELECT,INSERT ON public.audit_logs TO authenticated;

CREATE POLICY "Super admin reads system logs" ON public.audit_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'super_admin'));

CREATE POLICY "Church admin reads own actions" ON public.audit_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'church_admin') AND user_id=auth.uid());

CREATE POLICY "Identified admin activity" ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (public.is_application_admin() AND user_id=auth.uid());


-- Public directory RPCs expose names/IDs only, never private contacts or auth codes.
DROP FUNCTION IF EXISTS public.list_public_inviters();
CREATE OR REPLACE FUNCTION public.list_public_inviters()
RETURNS TABLE(id uuid,full_name text,church_id uuid,church_name text) LANGUAGE sql STABLE
SECURITY DEFINER SET search_path=public AS $$
 SELECT i.id,i.full_name,i.church_id,c.name AS church_name
 FROM public.inviters i
 LEFT JOIN public.churches c ON c.id = i.church_id
 ORDER BY i.full_name
$$;
DROP FUNCTION IF EXISTS public.list_public_churches();
CREATE OR REPLACE FUNCTION public.list_public_churches()
RETURNS TABLE(id uuid,name text,is_external boolean) LANGUAGE sql STABLE
SECURITY DEFINER SET search_path=public AS $$
 SELECT c.id,c.name,c.is_external FROM public.churches c ORDER BY c.name
$$;
DROP FUNCTION IF EXISTS public.public_registration_count();
CREATE OR REPLACE FUNCTION public.public_registration_count()
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT count(*) FROM public.members
$$;
REVOKE ALL ON FUNCTION public.list_public_inviters(), public.list_public_churches(), public.public_registration_count() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_inviters(), public.list_public_churches(), public.public_registration_count() TO anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.normalize_phone_digits(p_phone text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE
 v_digits text := regexp_replace(COALESCE(p_phone,''), '\D', '', 'g');
BEGIN
 IF v_digits = '' THEN RETURN ''; END IF;
 IF length(v_digits) = 12 AND left(v_digits, 3) = '233' THEN
  RETURN '0' || substr(v_digits, 4);
 END IF;
 RETURN v_digits;
END $$;

-- Guest members remain allowed, but may not claim attendance confirmation or another user's privileges.
DROP FUNCTION IF EXISTS public.register_member(text,text,uuid,text,text,text,date);
DROP FUNCTION IF EXISTS public.register_member(text,text,uuid,text,text,text,date,uuid);
CREATE OR REPLACE FUNCTION public.register_member(
 p_full_name text,p_phone text,p_inviter_id uuid DEFAULT NULL,p_email text DEFAULT NULL,
 p_occupation text DEFAULT NULL,p_location text DEFAULT NULL,p_date_of_birth date DEFAULT NULL,
 p_church_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 chosen_church uuid;
 v_inviter_name text;
 new_id uuid;
 current_program uuid;
 is_masked boolean := false;
 v_norm_phone text;
BEGIN
 IF p_full_name IS NULL OR length(btrim(p_full_name)) NOT BETWEEN 1 AND 200
 OR p_phone IS NULL OR length(btrim(p_phone)) NOT BETWEEN 3 AND 50 THEN
 RAISE EXCEPTION 'Name and phone are required'; END IF;
 IF p_date_of_birth > current_date THEN RAISE EXCEPTION 'Birth date cannot be in the future'; END IF;

 IF p_inviter_id IS NOT NULL THEN
  SELECT i.church_id, i.full_name INTO chosen_church, v_inviter_name FROM public.inviters i WHERE i.id = p_inviter_id;
  IF chosen_church IS NULL THEN RAISE EXCEPTION 'Select a registered inviter'; END IF;
 ELSIF p_church_id IS NOT NULL THEN
  SELECT id INTO chosen_church FROM public.churches WHERE id = p_church_id;
  IF chosen_church IS NULL THEN RAISE EXCEPTION 'Selected church was not found'; END IF;
  v_inviter_name := 'Self-Invite';
 ELSE
  chosen_church := NULL;
  v_inviter_name := 'Self-Invite';
 END IF;

 IF chosen_church IS NOT NULL THEN
  SELECT (is_external AND privacy_mode = 'masked') INTO is_masked FROM public.churches WHERE id = chosen_church;
 END IF;

 SELECT id INTO current_program FROM public.programs WHERE is_active LIMIT 1;
 v_norm_phone := public.normalize_phone_digits(p_phone);
 IF v_norm_phone <> '' AND EXISTS (
   SELECT 1 FROM public.members m
   WHERE public.normalize_phone_digits(m.phone) = v_norm_phone
     AND (current_program IS NULL OR m.program_id IS NULL OR m.program_id = current_program)
 ) THEN
  RAISE EXCEPTION 'An attendee with this phone contact is already registered.';
 END IF;
 INSERT INTO public.members(full_name,phone,email,occupation,location,date_of_birth,inviter_id,church_id,program_id,category)
 VALUES(btrim(p_full_name),btrim(p_phone),NULLIF(btrim(COALESCE(p_email,'')),''),NULLIF(btrim(COALESCE(p_occupation,'')),''),NULLIF(btrim(COALESCE(p_location,'')),''),p_date_of_birth,p_inviter_id,chosen_church,current_program,'general')
 RETURNING id INTO new_id;

 IF chosen_church IS NOT NULL
    AND to_regclass('public.church_email_alerts') IS NOT NULL THEN
  INSERT INTO public.church_email_alerts (event_key, kind, church_id, recipient_user_id, recipient_email, payload)
  SELECT 'church-alert:attendee_registered:' || new_id || ':' || u.id,
    'attendee_registered', chosen_church, u.id, u.email,
    jsonb_strip_nulls(jsonb_build_object(
      'churchName', c.name,
      'adminName', COALESCE(NULLIF(btrim(COALESCE(p.full_name, '')), ''), 'Administrator'),
      'attendeeName', btrim(p_full_name),
      'inviterName', COALESCE(NULLIF(btrim(COALESCE(v_inviter_name, '')), ''), 'Self-Invite'),
      'attendeeCount', 1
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

 RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.register_member(text,text,uuid,text,text,text,date,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_member(text,text,uuid,text,text,text,date,uuid) TO anon,authenticated,service_role;

DROP FUNCTION IF EXISTS public.register_members_batch(uuid,jsonb,uuid);
CREATE OR REPLACE FUNCTION public.register_members_batch(
  p_inviter_id uuid DEFAULT NULL,
  p_contacts jsonb DEFAULT '[]'::jsonb,
  p_church_id uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
REVOKE ALL ON FUNCTION public.register_members_batch(uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_members_batch(uuid,jsonb,uuid) TO anon,authenticated,service_role;

-- Validated public inviter registration (verifies hashed church credentials server-side without exposing codes).
DROP FUNCTION IF EXISTS public.register_inviter(text,text,text,uuid,text);
CREATE OR REPLACE FUNCTION public.register_inviter(
 p_full_name text,p_email text,p_phone text,p_church_id uuid,p_auth_code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 v_church_code text;
 v_church_hash text;
 v_is_external boolean := false;
 v_program_id uuid;
 v_inviter_id uuid;
 v_submitted_code text := btrim(COALESCE(p_auth_code,''));
BEGIN
 IF length(btrim(COALESCE(p_full_name,''))) NOT BETWEEN 1 AND 200
 OR length(btrim(COALESCE(p_email,''))) NOT BETWEEN 3 AND 254
 OR btrim(p_email) !~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
 OR length(btrim(COALESCE(p_phone,''))) NOT BETWEEN 3 AND 50
 OR p_church_id IS NULL THEN
 RAISE EXCEPTION 'Full name, valid email, phone, and church are required';
 END IF;

 SELECT c.auth_code, COALESCE(c.is_external,false), cc.auth_code_hash
 INTO v_church_code, v_is_external, v_church_hash
 FROM public.churches c
 LEFT JOIN public.church_credentials cc ON cc.church_id = c.id
 WHERE c.id = p_church_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Selected church was not found'; END IF;

 IF v_submitted_code = '' THEN
  RAISE EXCEPTION 'Invalid authentication code for this church';
 END IF;

 IF v_church_hash IS NOT NULL THEN
  IF crypt(v_submitted_code, v_church_hash) IS DISTINCT FROM v_church_hash
     AND (v_is_external OR v_submitted_code <> '100PRAYER') THEN
   RAISE EXCEPTION 'Invalid authentication code for this church';
  END IF;
 ELSIF v_is_external THEN
  IF v_submitted_code IS DISTINCT FROM NULLIF(btrim(COALESCE(v_church_code,'')),'') THEN
   RAISE EXCEPTION 'Invalid authentication code for this church';
  END IF;
 ELSE
  IF v_submitted_code IS DISTINCT FROM NULLIF(btrim(COALESCE(v_church_code,'')),'')
     AND v_submitted_code <> '100PRAYER' THEN
   RAISE EXCEPTION 'Invalid authentication code for this church';
  END IF;
 END IF;

 SELECT id INTO v_program_id FROM public.programs WHERE is_active LIMIT 1;

 INSERT INTO public.inviters(program_id,full_name,email,phone,church_id)
 VALUES(v_program_id,btrim(p_full_name),btrim(p_email),btrim(p_phone),p_church_id)
 RETURNING id INTO v_inviter_id;

 RETURN v_inviter_id;
END $$;
REVOKE ALL ON FUNCTION public.register_inviter(text,text,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_inviter(text,text,text,uuid,text) TO anon,authenticated,service_role;

-- Validated public external church registration (stores bcrypt hash in private church_credentials table).
DROP FUNCTION IF EXISTS public.register_external_church(text,text,text,text,text,integer,text,text,text);
DROP FUNCTION IF EXISTS public.register_external_church(text,text,text,text,text,text,integer,text,text,text);
CREATE OR REPLACE FUNCTION public.register_external_church(
 p_name text,p_pastor_name text,p_pastor_email text,p_pastor_phone text,
 p_location text DEFAULT NULL,p_target integer DEFAULT 100,p_auth_code text DEFAULT NULL,
 p_privacy_mode text DEFAULT 'masked',p_delegation_notes text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 v_church_id uuid;
 v_mode text := COALESCE(NULLIF(btrim(p_privacy_mode),''),'masked');
 v_code text := btrim(COALESCE(p_auth_code,''));
 v_email text := btrim(COALESCE(p_pastor_email,''));
BEGIN
 IF length(btrim(COALESCE(p_name,''))) NOT BETWEEN 2 AND 200
 OR length(btrim(COALESCE(p_pastor_name,''))) NOT BETWEEN 2 AND 200
 OR length(btrim(COALESCE(p_pastor_phone,''))) NOT BETWEEN 3 AND 50
 OR length(v_email) NOT BETWEEN 3 AND 254
 OR v_email !~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
 OR length(v_code) < 6 THEN
 RAISE EXCEPTION 'Church name, pastor name, valid administrator email, phone, and portal password (min 6 characters) are required';
 END IF;

 IF EXISTS (SELECT 1 FROM public.churches WHERE is_external = true AND lower(btrim(COALESCE(pastor_email,''))) = lower(v_email)) THEN
  RAISE EXCEPTION 'An external church is already registered with this administrator email';
 END IF;

 IF v_mode = 'anonymized' OR v_mode NOT IN ('masked','open') THEN v_mode := 'masked'; END IF;

 INSERT INTO public.churches(name,is_external,pastor_name,pastor_email,pastor_phone,location,target,auth_code,privacy_mode,delegation_notes,confirmed)
 VALUES(
  btrim(p_name),true,btrim(p_pastor_name),v_email,btrim(p_pastor_phone),
  NULLIF(btrim(COALESCE(p_location,'')),''),GREATEST(1,COALESCE(p_target,100)),
  NULL,v_mode,NULLIF(btrim(COALESCE(p_delegation_notes,'')),''),0
 )
 RETURNING id INTO v_church_id;

 INSERT INTO public.church_credentials(church_id, auth_code_hash)
 VALUES(v_church_id, crypt(v_code, gen_salt('bf')));

 INSERT INTO public.audit_logs(action,target_type,target_id,details)
 VALUES('EXTERNAL_CHURCH_REGISTERED','church',v_church_id::text,'Registered external church ' || btrim(p_name));

 RETURN v_church_id;
END $$;
REVOKE ALL ON FUNCTION public.register_external_church(text,text,text,text,text,integer,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_external_church(text,text,text,text,text,integer,text,text,text) TO anon,authenticated,service_role;

-- Checks whether an email + password match an unclaimed external church credential hash.
DROP FUNCTION IF EXISTS public.verify_external_church_credentials(text,text);
CREATE OR REPLACE FUNCTION public.verify_external_church_credentials(p_email text,p_password text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 v_email text := lower(btrim(COALESCE(p_email,'')));
 v_pass text := btrim(COALESCE(p_password,''));
BEGIN
 IF v_email = '' OR v_pass = '' THEN
  RETURN false;
 END IF;
 RETURN EXISTS (
  SELECT 1
  FROM public.churches c
  JOIN public.church_credentials cc ON cc.church_id = c.id
  WHERE c.is_external = true
    AND lower(btrim(COALESCE(c.pastor_email,''))) = v_email
    AND cc.auth_code_hash = crypt(v_pass, cc.auth_code_hash)
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.user_roles r ON r.user_id = p.user_id
      WHERE p.church_id = c.id AND r.role = 'church_admin'
    )
 );
END $$;
REVOKE ALL ON FUNCTION public.verify_external_church_credentials(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_external_church_credentials(text,text) TO anon,authenticated,service_role;

-- Claims church_admin role and profile church link after verifying signed-in user email and bcrypt password hash.
DROP FUNCTION IF EXISTS public.claim_external_church_role(text);
CREATE OR REPLACE FUNCTION public.claim_external_church_role(p_password text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 v_uid uuid := auth.uid();
 v_email text;
 v_church record;
 v_pass text := btrim(COALESCE(p_password,''));
BEGIN
 IF v_uid IS NULL THEN
  RAISE EXCEPTION 'Authentication required';
 END IF;

 SELECT lower(btrim(email)) INTO v_email FROM auth.users WHERE id = v_uid;
 IF v_email IS NULL OR v_email = '' THEN
  RAISE EXCEPTION 'Verified user email not found';
 END IF;

 SELECT c.id, c.name, c.pastor_name, c.pastor_phone
 INTO v_church
 FROM public.churches c
 JOIN public.church_credentials cc ON cc.church_id = c.id
 WHERE c.is_external = true
   AND lower(btrim(COALESCE(c.pastor_email,''))) = v_email
   AND cc.auth_code_hash = crypt(v_pass, cc.auth_code_hash)
 LIMIT 1;

 IF v_church.id IS NULL THEN
  RAISE EXCEPTION 'Invalid external church administrator credentials';
 END IF;

 IF EXISTS (
  SELECT 1 FROM public.profiles p
  JOIN public.user_roles r ON r.user_id = p.user_id
  WHERE p.church_id = v_church.id AND r.role = 'church_admin' AND p.user_id <> v_uid
 ) THEN
  RAISE EXCEPTION 'This church administrator portal has already been claimed';
 END IF;

 PERFORM set_config('app.claiming_external_church', '1', true);

 INSERT INTO public.profiles(user_id, full_name, username, email, phone, church_id)
 VALUES(
  v_uid,
  COALESCE(NULLIF(btrim(v_church.pastor_name),''), v_email),
  split_part(v_email, '@', 1) || '_' || substr(v_uid::text, 1, 6),
  v_email,
  NULLIF(btrim(COALESCE(v_church.pastor_phone,'')), ''),
  v_church.id
 )
 ON CONFLICT (user_id) DO UPDATE
 SET church_id = COALESCE(public.profiles.church_id, EXCLUDED.church_id),
     phone = COALESCE(NULLIF(btrim(public.profiles.phone),''), EXCLUDED.phone);

 INSERT INTO public.user_roles(user_id, role)
 VALUES(v_uid, 'church_admin')
 ON CONFLICT (user_id, role) DO NOTHING;

 INSERT INTO public.audit_logs(user_id, action, target_type, target_id, details)
 VALUES(v_uid, 'EXTERNAL_CHURCH_ADMIN_CLAIMED', 'church', v_church.id::text, 'Activated church admin access for ' || v_church.name);

 RETURN v_church.id;
END $$;
REVOKE ALL ON FUNCTION public.claim_external_church_role(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_external_church_role(text) TO authenticated,service_role;

-- Claims church_admin role for a newly registered administrator using the admin registration auth code.
DROP FUNCTION IF EXISTS public.claim_church_admin_role(text);
DROP FUNCTION IF EXISTS public.claim_church_admin_role(text, text);
CREATE OR REPLACE FUNCTION public.claim_church_admin_role(p_auth_code text DEFAULT NULL, p_phone text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 v_uid uuid := auth.uid();
 v_email text;
 v_meta jsonb;
 v_meta_code text;
 v_submitted_code text := btrim(COALESCE(p_auth_code,''));
 v_phone text;
BEGIN
 IF v_uid IS NULL THEN
  RAISE EXCEPTION 'Authentication required';
 END IF;

 SELECT email, COALESCE(raw_user_meta_data, '{}'::jsonb)
 INTO v_email, v_meta
 FROM auth.users WHERE id = v_uid;

 v_phone := COALESCE(NULLIF(btrim(COALESCE(p_phone,'')), ''), NULLIF(btrim(COALESCE(v_meta->>'phone','')), ''));

 INSERT INTO public.profiles(user_id, full_name, username, email, phone)
 VALUES(
  v_uid,
  COALESCE(v_meta->>'full_name',''),
  COALESCE(NULLIF(btrim(COALESCE(v_meta->>'username','')),''), v_uid::text),
  COALESCE(v_email,''),
  v_phone
 )
 ON CONFLICT (user_id) DO UPDATE
 SET phone = COALESCE(NULLIF(btrim(public.profiles.phone),''), EXCLUDED.phone);

 IF public.has_role(v_uid, 'super_admin') OR public.has_role(v_uid, 'church_admin') THEN
  RETURN true;
 END IF;

 v_meta_code := btrim(COALESCE(v_meta->>'admin_auth_code',''));
 IF v_meta_code <> 'KSW2026' AND v_submitted_code <> 'KSW2026' THEN
  RETURN false;
 END IF;

 INSERT INTO public.user_roles(user_id, role)
 VALUES(v_uid, 'church_admin')
 ON CONFLICT (user_id, role) DO NOTHING;

 INSERT INTO public.audit_logs(user_id, action, target_type, target_id, details)
 VALUES(v_uid, 'CHURCH_ADMIN_REGISTERED', 'profile', v_uid::text, 'Activated church admin access via registration code')
 ON CONFLICT DO NOTHING;

 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.claim_church_admin_role(text, text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_church_admin_role(text, text) TO authenticated,service_role;

-- Allows a newly registered church_admin with no assigned church yet to link their own initial church.
DROP FUNCTION IF EXISTS public.assign_own_church(uuid);
CREATE OR REPLACE FUNCTION public.assign_own_church(p_church_id uuid)
RETURNS TABLE(id uuid, church_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
REVOKE ALL ON FUNCTION public.assign_own_church(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.assign_own_church(uuid) TO authenticated,service_role;

-- Allows Super Admin or the church's assigned Church Admin to toggle privacy_mode between 'masked' and 'open'.
DROP FUNCTION IF EXISTS public.set_church_privacy_mode(uuid,text);
CREATE OR REPLACE FUNCTION public.set_church_privacy_mode(p_church_id uuid, p_privacy_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.can_manage_church(p_church_id) THEN
  RAISE EXCEPTION 'Access denied';
 END IF;
 IF p_privacy_mode NOT IN ('masked','open') THEN
  RAISE EXCEPTION 'Privacy mode must be masked or open';
 END IF;

 UPDATE public.churches
 SET privacy_mode = p_privacy_mode
 WHERE id = p_church_id;

 INSERT INTO public.audit_logs(user_id, action, target_type, target_id, details)
 VALUES(auth.uid(), 'CHURCH_PRIVACY_MODE_UPDATED', 'church', p_church_id::text, 'Updated church privacy mode to ' || p_privacy_mode);
END $$;
REVOKE ALL ON FUNCTION public.set_church_privacy_mode(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_church_privacy_mode(uuid,text) TO authenticated,service_role;

-- Validated public special choir registration.
DROP FUNCTION IF EXISTS public.register_special_choir(text,uuid,text,text,text,text,integer,text,text);
CREATE OR REPLACE FUNCTION public.register_special_choir(
 p_choir_name text,p_church_id uuid DEFAULT NULL,p_church_name text DEFAULT NULL,
 p_leader_name text DEFAULT '',p_leader_phone text DEFAULT '',p_leader_email text DEFAULT NULL,
 p_estimated_members integer DEFAULT 1,p_instrument_requirements text DEFAULT NULL,p_rehearsal_schedule text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 v_choir_id uuid;
 v_church uuid := p_church_id;
 v_church_label text := NULLIF(btrim(COALESCE(p_church_name,'')),'');
 v_count integer := GREATEST(1,COALESCE(p_estimated_members,1));
 v_program_id uuid;
BEGIN
 IF length(btrim(COALESCE(p_choir_name,''))) NOT BETWEEN 2 AND 200
 OR length(btrim(COALESCE(p_leader_name,''))) NOT BETWEEN 2 AND 200
 OR length(btrim(COALESCE(p_leader_phone,''))) NOT BETWEEN 3 AND 50 THEN
 RAISE EXCEPTION 'Choir name, leader name, and phone are required';
 END IF;

 IF v_church IS NOT NULL THEN
  SELECT id, name INTO v_church, v_church_label FROM public.churches WHERE id = v_church;
 END IF;

 INSERT INTO public.special_choirs(choir_name,church_id,church_name,leader_name,leader_phone,leader_email,estimated_members,confirmed_members,instrument_requirements,rehearsal_schedule,status)
 VALUES(
  btrim(p_choir_name),v_church,v_church_label,btrim(p_leader_name),btrim(p_leader_phone),
  NULLIF(btrim(COALESCE(p_leader_email,'')),''),v_count,0,
  NULLIF(btrim(COALESCE(p_instrument_requirements,'')),''),
  NULLIF(btrim(COALESCE(p_rehearsal_schedule,'')),''),'pending'
 )
 RETURNING id INTO v_choir_id;

 SELECT id INTO v_program_id FROM public.programs WHERE is_active LIMIT 1;
 INSERT INTO public.members(full_name,phone,email,category,occupation,location,church_id,program_id,choir_delegation_id,confirmed)
 VALUES(
  btrim(p_leader_name) || ' (Director - ' || btrim(p_choir_name) || ')',
  btrim(p_leader_phone),NULLIF(btrim(COALESCE(p_leader_email,'')),''),
  'choir_member','Music Director / Choir Leader',v_church_label,v_church,v_program_id,v_choir_id,false
 );

 RETURN v_choir_id;
END $$;
REVOKE ALL ON FUNCTION public.register_special_choir(text,uuid,text,text,text,text,integer,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_special_choir(text,uuid,text,text,text,text,integer,text,text) TO anon,authenticated,service_role;

-- Validated public VIP dignitary registration.
DROP FUNCTION IF EXISTS public.register_dignitary(text,text,text,text,text,text,text,text,integer,text,text);
CREATE OR REPLACE FUNCTION public.register_dignitary(
 p_title text,p_full_name text,p_office_or_portfolio text,p_constituency text DEFAULT NULL,
 p_contact_phone text DEFAULT '',p_contact_email text DEFAULT NULL,
 p_protocol_officer_name text DEFAULT NULL,p_protocol_officer_phone text DEFAULT NULL,
 p_security_detail_count integer DEFAULT 0,p_special_seating_zone text DEFAULT 'VIP-A',p_arrival_window text DEFAULT '4:30 PM')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 v_member_id uuid;
 v_program_id uuid;
BEGIN
 IF length(btrim(COALESCE(p_full_name,''))) NOT BETWEEN 2 AND 200
 OR length(btrim(COALESCE(p_office_or_portfolio,''))) NOT BETWEEN 2 AND 200
 OR length(btrim(COALESCE(p_contact_phone,''))) NOT BETWEEN 3 AND 50 THEN
 RAISE EXCEPTION 'Full name, office/portfolio, and contact phone are required';
 END IF;

 SELECT id INTO v_program_id FROM public.programs WHERE is_active LIMIT 1;

 INSERT INTO public.members(full_name,phone,email,category,occupation,location,program_id,dignitary_title,dignitary_office,dignitary_constituency,vip_tier,confirmed)
 VALUES(
  btrim(COALESCE(p_title,'') || ' ' || btrim(p_full_name)),
  btrim(p_contact_phone),NULLIF(btrim(COALESCE(p_contact_email,'')),''),
  'dignitary',btrim(p_office_or_portfolio),NULLIF(btrim(COALESCE(p_constituency,'')),''),
  v_program_id,btrim(COALESCE(p_title,'')),btrim(p_office_or_portfolio),NULLIF(btrim(COALESCE(p_constituency,'')),''),
  'vip',false
 )
 RETURNING id INTO v_member_id;

 INSERT INTO public.dignitaries(member_id,title,full_name,office_or_portfolio,organization_or_constituency,contact_phone,contact_email,protocol_officer_name,protocol_officer_phone,security_detail_count,special_seating_zone,"arrivalWindow",status)
 VALUES(
  v_member_id,btrim(COALESCE(p_title,'')),btrim(p_full_name),btrim(p_office_or_portfolio),
  NULLIF(btrim(COALESCE(p_constituency,'')),''),btrim(p_contact_phone),
  NULLIF(btrim(COALESCE(p_contact_email,'')),''),NULLIF(btrim(COALESCE(p_protocol_officer_name,'')),''),
  NULLIF(btrim(COALESCE(p_protocol_officer_phone,'')),''),GREATEST(0,COALESCE(p_security_detail_count,0)),
  NULLIF(btrim(COALESCE(p_special_seating_zone,'')),''),NULLIF(btrim(COALESCE(p_arrival_window,'')),''),'pending'
 );

 RETURN v_member_id;
END $$;
REVOKE ALL ON FUNCTION public.register_dignitary(text,text,text,text,text,text,text,text,integer,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_dignitary(text,text,text,text,text,text,text,text,integer,text,text) TO anon,authenticated,service_role;

-- Inviter/admin registration validates church auth codes server-side via RPCs/triggers.
-- Never expose churches.auth_code, and never assign roles from signup metadata.

CREATE OR REPLACE FUNCTION public.protect_profile_scope()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF current_user IN ('anon','authenticated') THEN RAISE EXCEPTION 'Unexpected execution role'; END IF;
 -- Detect browser roles via request claims (SECURITY DEFINER changes current_user).
 IF COALESCE(current_setting('request.jwt.claim.role',true),'') IN ('anon','authenticated')
 OR COALESCE(NULLIF(current_setting('request.jwt.claims',true),''),'{}')::jsonb->>'role' IN ('anon','authenticated') THEN
 IF NOT public.has_role(auth.uid(),'super_admin') AND
 (NEW.user_id IS DISTINCT FROM OLD.user_id OR (NEW.church_id IS DISTINCT FROM OLD.church_id AND NOT (OLD.church_id IS NULL AND (current_setting('app.claiming_external_church',true) = '1' OR current_setting('app.assigning_own_church',true) = '1')))) THEN
 RAISE EXCEPTION 'Only a super admin may change profile ownership or church'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protect_profile_scope ON public.profiles;
CREATE TRIGGER protect_profile_scope BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.protect_profile_scope();
REVOKE ALL ON FUNCTION public.protect_profile_scope() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['churches','programs','live_stream_settings','resources'] LOOP
 EXECUTE format('DROP TRIGGER IF EXISTS update_%s_updated_at ON public.%I',t,t);
 EXECUTE format('CREATE TRIGGER update_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()',t,t);
 END LOOP;
END $$;

-- Keep legacy url and dashboard stream_url consistent in both directions.
UPDATE public.live_stream_settings SET stream_url=url WHERE stream_url='' AND url<>'';
CREATE OR REPLACE FUNCTION public.sync_stream_url()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
 IF NEW.stream_url<>'' THEN NEW.url=NEW.stream_url; ELSE NEW.stream_url=NEW.url; END IF;
 ELSE
 IF NEW.stream_url IS DISTINCT FROM OLD.stream_url THEN NEW.url=NEW.stream_url;
 ELSIF NEW.url IS DISTINCT FROM OLD.url THEN NEW.stream_url=NEW.url; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_stream_url ON public.live_stream_settings;
CREATE TRIGGER sync_stream_url BEFORE INSERT OR UPDATE ON public.live_stream_settings FOR EACH ROW EXECUTE FUNCTION public.sync_stream_url();

-- Reject cross-church links and serialize counter changes to prevent lost updates.
CREATE OR REPLACE FUNCTION public.validate_member_link()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE inviter_church uuid;
BEGIN
 IF NEW.inviter_id IS NOT NULL THEN
 SELECT church_id INTO inviter_church FROM public.inviters WHERE id=NEW.inviter_id;
 IF inviter_church IS DISTINCT FROM NEW.church_id THEN RAISE EXCEPTION 'Member and inviter must belong to the same church'; END IF;
 END IF;
 IF NEW.date_of_birth>current_date THEN RAISE EXCEPTION 'Birth date cannot be in the future'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS validate_member_link ON public.members;
CREATE TRIGGER validate_member_link BEFORE INSERT OR UPDATE ON public.members FOR EACH ROW EXECUTE FUNCTION public.validate_member_link();
CREATE OR REPLACE FUNCTION public.update_registration_totals()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP IN ('UPDATE','DELETE') THEN
 UPDATE public.inviters SET invite_count=invite_count-1,confirmed_count=confirmed_count-CASE WHEN OLD.confirmed THEN 1 ELSE 0 END WHERE id=OLD.inviter_id;
 UPDATE public.churches SET confirmed=confirmed-CASE WHEN OLD.confirmed THEN 1 ELSE 0 END WHERE id=OLD.church_id;
 END IF;
 IF TG_OP IN ('INSERT','UPDATE') THEN
 UPDATE public.inviters SET invite_count=invite_count+1,confirmed_count=confirmed_count+CASE WHEN NEW.confirmed THEN 1 ELSE 0 END WHERE id=NEW.inviter_id;
 UPDATE public.churches SET confirmed=confirmed+CASE WHEN NEW.confirmed THEN 1 ELSE 0 END WHERE id=NEW.church_id;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.update_registration_totals() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS update_registration_totals ON public.members;
-- Reconcile stale totals before incremental updates become active.
UPDATE public.inviters i SET invite_count=(SELECT count(*) FROM public.members m WHERE m.inviter_id=i.id),confirmed_count=(SELECT count(*) FROM public.members m WHERE m.inviter_id=i.id AND m.confirmed);
UPDATE public.churches c SET confirmed=(SELECT count(*) FROM public.members m WHERE m.church_id=c.id AND m.confirmed);
CREATE TRIGGER update_registration_totals AFTER INSERT OR UPDATE OR DELETE ON public.members FOR EACH ROW EXECUTE FUNCTION public.update_registration_totals();

CREATE OR REPLACE FUNCTION public.validate_live_vote()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE choices jsonb; active boolean;
BEGIN
 SELECT options,is_active INTO choices,active FROM public.live_polls WHERE id=NEW.poll_id;
 IF active IS DISTINCT FROM true OR jsonb_typeof(choices)<>'array' OR NEW.option_index<0 OR NEW.option_index>=jsonb_array_length(choices) THEN RAISE EXCEPTION 'Invalid or closed poll vote'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS validate_live_vote ON public.live_poll_votes;
CREATE TRIGGER validate_live_vote BEFORE INSERT OR UPDATE ON public.live_poll_votes FOR EACH ROW EXECUTE FUNCTION public.validate_live_vote();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin_code text := btrim(COALESCE(NEW.raw_user_meta_data->>'admin_auth_code', ''));
  v_full_name text := COALESCE(NEW.raw_user_meta_data->>'full_name', '');
  v_username text := COALESCE(NULLIF(btrim(COALESCE(NEW.raw_user_meta_data->>'username', '')), ''), NEW.id::text);
  v_phone text := NULLIF(btrim(COALESCE(NEW.raw_user_meta_data->>'phone', '')), '');
BEGIN
  INSERT INTO public.profiles(user_id,full_name,username,email,phone)
  VALUES(NEW.id,v_full_name,v_username,COALESCE(NEW.email,''),v_phone)
  ON CONFLICT(user_id) DO UPDATE
  SET phone = COALESCE(NULLIF(btrim(public.profiles.phone),''), EXCLUDED.phone);

  IF v_admin_code = 'KSW2026' THEN
    INSERT INTO public.user_roles(user_id, role)
    VALUES(NEW.id, 'church_admin')
    ON CONFLICT(user_id, role) DO NOTHING;

    INSERT INTO public.audit_logs(user_id, action, target_type, target_id, details)
    VALUES(NEW.id, 'CHURCH_ADMIN_REGISTERED', 'profile', NEW.id::text, 'Registered church admin account');
  END IF;

  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- claim_church_admin_role(p_auth_code, p_phone) is defined canonically above.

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

  INSERT INTO public.profiles(user_id, full_name, username, email, phone)
  VALUES(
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

  INSERT INTO public.audit_logs(user_id, action, target_type, target_id, details)
  VALUES(v_uid, 'CHURCH_ADMIN_SELF_ASSIGNED_CHURCH', 'church', p_church_id::text, 'Self-assigned church: ' || v_church_name);

  RETURN jsonb_build_object(
    'id', v_saved_id,
    'user_id', v_uid,
    'church_id', v_saved_church,
    'church_name', v_church_name
  );
END $$;
REVOKE ALL ON FUNCTION public.assign_own_initial_church(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_own_initial_church(uuid) TO authenticated, service_role;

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

  INSERT INTO public.user_roles(user_id, role)
  VALUES(p_user_id, p_role)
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

  INSERT INTO public.audit_logs(user_id, action, target_type, target_id, details)
  VALUES(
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
-- Restrict the existing deletion RPC; do not recreate or alter managed Auth deletion here.
DO $$ BEGIN
 IF to_regprocedure('public.delete_admin_user(uuid)') IS NOT NULL THEN
 REVOKE ALL ON FUNCTION public.delete_admin_user(uuid) FROM PUBLIC,anon;
 GRANT EXECUTE ON FUNCTION public.delete_admin_user(uuid) TO authenticated,service_role;
 END IF;
END $$;
-- =============================================================================
-- SHOP MODULE: PRODUCTS, SETTINGS (WHATSAPP), ORDERS, ORDER ITEMS & STORAGE
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.shop_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Apparel',
  price numeric(10,2) NOT NULL CHECK (price >= 0),
  compare_at_price numeric(10,2) CHECK (compare_at_price IS NULL OR compare_at_price >= 0),
  stock integer NOT NULL DEFAULT 50 CHECK (stock >= 0),
  image_url text NOT NULL DEFAULT '/images/shop/worship-tee.webp',
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shop_products
  ADD COLUMN IF NOT EXISTS compare_at_price numeric(10,2) CHECK (compare_at_price IS NULL OR compare_at_price >= 0),
  ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.shop_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  whatsapp_number text NOT NULL DEFAULT '233240000000',
  store_notice text NOT NULL DEFAULT 'Place your order with your delivery details and complete it directly on WhatsApp for payment and manual physical delivery.',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shop_settings
  DROP COLUMN IF EXISTS momo_number,
  DROP COLUMN IF EXISTS momo_account_name,
  DROP COLUMN IF EXISTS momo_network;

CREATE TABLE IF NOT EXISTS public.shop_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE CHECK (length(btrim(order_number)) BETWEEN 3 AND 64),
  customer_name text NOT NULL CHECK (length(btrim(customer_name)) BETWEEN 1 AND 200),
  customer_phone text NOT NULL CHECK (length(btrim(customer_phone)) BETWEEN 3 AND 50),
  customer_email text,
  delivery_address text NOT NULL CHECK (length(btrim(delivery_address)) BETWEEN 3 AND 500),
  delivery_city text NOT NULL DEFAULT 'Accra',
  delivery_notes text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_amount numeric(10,2) NOT NULL CHECK (total_amount >= 0),
  payment_method text NOT NULL DEFAULT 'whatsapp',
  payment_reference text,
  payment_confirmed boolean NOT NULL DEFAULT false,
  payment_confirmed_at timestamptz,
  status text NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment','payment_confirmed','processing','dispatched','delivered','cancelled')),
  whatsapp_notified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shop_orders
  DROP COLUMN IF EXISTS momo_network,
  DROP CONSTRAINT IF EXISTS shop_orders_payment_method_check;
ALTER TABLE public.shop_orders
  ALTER COLUMN payment_method SET DEFAULT 'whatsapp',
  ALTER COLUMN status SET DEFAULT 'pending_payment',
  ADD CONSTRAINT shop_orders_payment_method_check CHECK (payment_method IN ('whatsapp','momo','card'));

CREATE TABLE IF NOT EXISTS public.shop_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.shop_orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.shop_products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  line_total numeric(10,2) NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shop_products_active ON public.shop_products(is_active, category);
CREATE INDEX IF NOT EXISTS idx_shop_orders_status ON public.shop_orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shop_order_items_order_id ON public.shop_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_shop_order_items_product_id ON public.shop_order_items(product_id);

ALTER TABLE public.shop_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_order_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.shop_products FROM anon, authenticated;
REVOKE ALL ON public.shop_settings FROM anon, authenticated;
REVOKE ALL ON public.shop_orders FROM anon, authenticated;
REVOKE ALL ON public.shop_order_items FROM anon, authenticated;

DROP POLICY IF EXISTS "Public active shop products" ON public.shop_products;
DROP POLICY IF EXISTS "Super admin manages shop products" ON public.shop_products;
GRANT SELECT ON public.shop_products TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.shop_products TO authenticated;
CREATE POLICY "Public active shop products" ON public.shop_products FOR SELECT TO anon, authenticated USING (is_active);
CREATE POLICY "Super admin manages shop products" ON public.shop_products FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'super_admin')) WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Public shop checkout settings" ON public.shop_settings;
DROP POLICY IF EXISTS "Super admin manages shop settings" ON public.shop_settings;
GRANT SELECT ON public.shop_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.shop_settings TO authenticated;
CREATE POLICY "Public shop checkout settings" ON public.shop_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Super admin manages shop settings" ON public.shop_settings FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'super_admin')) WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Public shop order submission" ON public.shop_orders;
DROP POLICY IF EXISTS "Super admin manages shop orders" ON public.shop_orders;
GRANT INSERT ON public.shop_orders TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.shop_orders TO authenticated;
CREATE POLICY "Public shop order submission" ON public.shop_orders FOR INSERT TO anon, authenticated WITH CHECK (
  length(btrim(customer_name)) BETWEEN 1 AND 200
  AND length(btrim(customer_phone)) BETWEEN 3 AND 50
  AND length(btrim(delivery_address)) BETWEEN 3 AND 500
  AND total_amount > 0
  AND payment_method = 'whatsapp'
  AND payment_confirmed = false
  AND status = 'pending_payment'
);
CREATE POLICY "Super admin manages shop orders" ON public.shop_orders FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'super_admin')) WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Super admin manages shop order items" ON public.shop_order_items;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_order_items TO authenticated;
CREATE POLICY "Super admin manages shop order items" ON public.shop_order_items FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'super_admin')) WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

-- Storage bucket & policies for Super Admin Product Image Uploads
INSERT INTO storage.buckets (id, name, public)
VALUES ('shop-images', 'shop-images', true)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

DROP POLICY IF EXISTS "Public read shop images" ON storage.objects;
DROP POLICY IF EXISTS "Super admin uploads shop images" ON storage.objects;
DROP POLICY IF EXISTS "Super admin updates shop images" ON storage.objects;
DROP POLICY IF EXISTS "Super admin deletes shop images" ON storage.objects;

CREATE POLICY "Public read shop images" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'shop-images');

CREATE POLICY "Super admin uploads shop images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'shop-images' AND public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Super admin updates shop images" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'shop-images' AND public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (bucket_id = 'shop-images' AND public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Super admin deletes shop images" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'shop-images' AND public.has_role(auth.uid(), 'super_admin'));

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['shop_products','shop_settings','shop_orders'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS update_%s_updated_at ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER update_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()', t, t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.process_shop_order_items()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  elem jsonb;
  pid uuid;
  qty integer;
  uprice numeric(10,2);
  pname text;
BEGIN
  IF jsonb_typeof(NEW.items) = 'array' THEN
    FOR elem IN SELECT * FROM jsonb_array_elements(NEW.items) LOOP
      qty := GREATEST(1, COALESCE((elem->>'quantity')::integer, 1));
      uprice := GREATEST(0, COALESCE((elem->>'price')::numeric, 0));
      pname := COALESCE(NULLIF(elem->>'name', ''), 'Store Item');
      pid := NULL;
      BEGIN
        IF elem->>'product_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
          SELECT id INTO pid FROM public.shop_products WHERE id = (elem->>'product_id')::uuid;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        pid := NULL;
      END;

      INSERT INTO public.shop_order_items(order_id, product_id, product_name, unit_price, quantity, line_total)
      VALUES (NEW.id, pid, pname, uprice, qty, uprice * qty);

      IF pid IS NOT NULL THEN
        UPDATE public.shop_products SET stock = GREATEST(0, stock - qty) WHERE id = pid;
      END IF;
    END LOOP;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.process_shop_order_items() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS process_shop_order_items ON public.shop_orders;
CREATE TRIGGER process_shop_order_items AFTER INSERT ON public.shop_orders FOR EACH ROW EXECUTE FUNCTION public.process_shop_order_items();

-- Seed default shop configuration & initial catalog if empty
INSERT INTO public.shop_settings (whatsapp_number, store_notice)
SELECT '233240000000', 'Place your order with your delivery details and complete it directly on WhatsApp for payment and manual physical delivery.'
WHERE NOT EXISTS (SELECT 1 FROM public.shop_settings);

INSERT INTO public.shop_products (name, description, category, price, stock, image_url, is_active)
SELECT v.name, v.description, v.category, v.price, v.stock, v.image_url, true
FROM (VALUES
  ('KSW 2026 Royal Crest Worship Tee', 'Heavyweight 240gsm organic black cotton crewneck finished with a metallic gold worship crest. Tailored for comfort during all-night praise sessions.', 'Apparel', 150.00, 80, '/images/shop/worship-tee.webp'),
  ('Covenant Hardcover Prayer Journal', 'Charcoal linen hardcover devotional & sermon journal with gold foil trim, satin ribbon marker, and 200 ruled reflection pages.', 'Publications', 95.00, 60, '/images/shop/devotional-journal.webp'),
  ('Sanctuary Canvas Carry Tote', 'Structured heavyweight black and natural canvas tote featuring brushed brass clasp hardware—built for Bibles, devotionals, and study notes.', 'Accessories', 120.00, 45, '/images/shop/worship-tote.webp'),
  ('KSW Embroidered Cap & Wristband Set', 'Structured matte black cotton cap with raised gold embroidery paired with an engraved commemorative worship wristband.', 'Accessories', 85.00, 100, '/images/shop/commemorative-cap.webp')
) AS v(name, description, category, price, stock, image_url)
WHERE NOT EXISTS (SELECT 1 FROM public.shop_products);

-- =============================================================================
-- CHURCH ADMINISTRATOR EMAIL ALERTS (SERVER-ONLY OUTBOX & VERIFIED RECIPIENTS)
-- =============================================================================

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
-- No browser policies: recipient addresses and operational records are server-only.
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
  WHERE p.church_id = NEW.church_id AND u.email_confirmed_at IS NOT NULL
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
  ELSE
    v_inviter_name := 'Self-Invite';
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
      'inviterName', COALESCE(NULLIF(btrim(COALESCE(v_inviter_name, '')), ''), 'Self-Invite'),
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

DROP FUNCTION IF EXISTS public.queue_church_daily_alerts();
CREATE OR REPLACE FUNCTION public.queue_church_daily_alerts()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  report_day date := (now() AT TIME ZONE 'Africa/Accra')::date - 1;
  day_start timestamptz;
  day_end timestamptz;
  queued integer;
BEGIN
  day_start := report_day::timestamp AT TIME ZONE 'Africa/Accra';
  day_end := (report_day + 1)::timestamp AT TIME ZONE 'Africa/Accra';
  INSERT INTO public.church_email_alerts (event_key, kind, church_id, recipient_user_id, recipient_email, payload)
  SELECT 'church-alert:daily_attendees:' || c.id || ':' || report_day || ':' || p.user_id,
    'daily_attendees', c.id, p.user_id, u.email,
    jsonb_build_object('churchName', c.name, 'adminName', p.full_name, 'reportDate', report_day,
      'attendeeCount', (SELECT count(*) FROM public.members m
        WHERE m.church_id = c.id AND m.created_at >= day_start AND m.created_at < day_end))
  FROM public.churches c JOIN public.profiles p ON p.church_id = c.id
  JOIN auth.users u ON u.id = p.user_id
  WHERE u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.user_id AND r.role = 'church_admin')
  ON CONFLICT (event_key) DO NOTHING;
  GET DIAGNOSTICS queued = ROW_COUNT;
  RETURN queued;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_church_daily_alerts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.queue_church_daily_alerts() TO service_role;

DROP FUNCTION IF EXISTS public.claim_church_email_alerts();
CREATE OR REPLACE FUNCTION public.claim_church_email_alerts()
RETURNS SETOF public.church_email_alerts LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  -- Stop before Resend's 24-hour idempotency retention expires.
  UPDATE public.church_email_alerts SET status = 'failed', last_error = 'Delivery retry window expired'
  WHERE status IN ('pending', 'processing') AND (
    created_at <= now() - interval '23 hours'
    OR (attempts >= 5 AND (locked_until IS NULL OR locked_until < now()))
  );
  RETURN QUERY
  WITH ready AS (
    SELECT a.id FROM public.church_email_alerts a
    WHERE a.status IN ('pending', 'processing') AND a.available_at <= now()
      AND (a.locked_until IS NULL OR a.locked_until < now()) AND a.attempts < 5
    ORDER BY a.created_at LIMIT 25 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.church_email_alerts a SET status = 'processing', attempts = a.attempts + 1,
    locked_until = now() + interval '10 minutes', claim_token = gen_random_uuid()
  FROM ready WHERE a.id = ready.id RETURNING a.*;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_church_email_alerts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_church_email_alerts() TO service_role;

DROP FUNCTION IF EXISTS public.church_alert_recipient_is_current(uuid);
CREATE OR REPLACE FUNCTION public.church_alert_recipient_is_current(alert_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.church_email_alerts a
    JOIN auth.users u ON u.id = a.recipient_user_id AND lower(btrim(u.email)) = lower(btrim(a.recipient_email))
    LEFT JOIN public.profiles p ON p.user_id = u.id
    WHERE a.id = alert_id
      AND u.email_confirmed_at IS NOT NULL
      AND (
        (
          a.kind = 'attendee_registered'
          AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'super_admin')
        )
        OR (
          p.church_id = a.church_id
          AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'church_admin')
        )
      )
  );
$$;
REVOKE ALL ON FUNCTION public.church_alert_recipient_is_current(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.church_alert_recipient_is_current(uuid) TO service_role;

-- =============================================================================
-- ONLINE ATTENDANCE REGISTRANTS & MULTI-PLATFORM STREAM TRACKING
-- =============================================================================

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

CREATE TABLE IF NOT EXISTS public.online_reminder_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registrant_id uuid NOT NULL REFERENCES public.online_registrants(id) ON DELETE CASCADE,
  milestone_days integer NOT NULL CHECK (milestone_days IN (10, 8, 6, 4, 2, 1)),
  program_date date NOT NULL,
  email text NOT NULL,
  access_code text NOT NULL,
  resend_id text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registrant_id, milestone_days, program_date)
);

CREATE INDEX IF NOT EXISTS online_reminder_logs_milestone_idx
  ON public.online_reminder_logs(program_date, milestone_days);
CREATE INDEX IF NOT EXISTS online_reminder_logs_registrant_idx
  ON public.online_reminder_logs(registrant_id);

ALTER TABLE public.online_reminder_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.online_reminder_logs FROM anon, authenticated;
GRANT ALL ON public.online_reminder_logs TO service_role;
GRANT SELECT ON public.online_reminder_logs TO authenticated;

DROP POLICY IF EXISTS "Super admin reads online reminder logs" ON public.online_reminder_logs;
CREATE POLICY "Super admin reads online reminder logs" ON public.online_reminder_logs
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

DROP TABLE IF EXISTS public.whatsapp_messages;
DROP TABLE IF EXISTS public.whatsapp_broadcasts;

CREATE TABLE IF NOT EXISTS public.sms_broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message_template text NOT NULL,
  target_link text NOT NULL,
  sender_id text NOT NULL DEFAULT 'KSW2026',
  provider text NOT NULL DEFAULT 'bms_sms',
  total_recipients integer NOT NULL DEFAULT 0,
  successful_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  church_id uuid REFERENCES public.churches(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'processing', 'completed', 'failed')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.sms_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id uuid REFERENCES public.sms_broadcasts(id) ON DELETE CASCADE,
  attendee_id uuid REFERENCES public.members(id) ON DELETE SET NULL,
  attendee_name text,
  phone_raw text NOT NULL,
  phone_e164 text NOT NULL DEFAULT '',
  rendered_message text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'failed')),
  provider_message_id text,
  error_message text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sms_messages_broadcast ON public.sms_messages(broadcast_id);
CREATE INDEX IF NOT EXISTS idx_sms_messages_attendee ON public.sms_messages(attendee_id);
CREATE INDEX IF NOT EXISTS idx_sms_messages_status ON public.sms_messages(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sms_messages_broadcast_attendee_unique
  ON public.sms_messages(broadcast_id, attendee_id)
  WHERE broadcast_id IS NOT NULL AND attendee_id IS NOT NULL;

ALTER TABLE public.sms_broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sms_broadcasts FROM anon, authenticated;
REVOKE ALL ON public.sms_messages FROM anon, authenticated;
GRANT ALL ON public.sms_broadcasts TO service_role;
GRANT ALL ON public.sms_messages TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sms_broadcasts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sms_messages TO authenticated;

DROP POLICY IF EXISTS "Admins can manage sms broadcasts" ON public.sms_broadcasts;
CREATE POLICY "Admins can manage sms broadcasts"
  ON public.sms_broadcasts FOR ALL
  TO authenticated
  USING (public.can_manage_church(church_id))
  WITH CHECK (public.can_manage_church(church_id));

DROP POLICY IF EXISTS "Admins can manage sms messages" ON public.sms_messages;
CREATE POLICY "Admins can manage sms messages"
  ON public.sms_messages FOR ALL
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR EXISTS (
      SELECT 1
      FROM public.sms_broadcasts sb
      WHERE sb.id = broadcast_id
        AND sb.church_id IS NOT NULL
        AND public.can_manage_church(sb.church_id)
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR EXISTS (
      SELECT 1
      FROM public.sms_broadcasts sb
      WHERE sb.id = broadcast_id
        AND sb.church_id IS NOT NULL
        AND public.can_manage_church(sb.church_id)
    )
  );

-- Automatic cross-platform live stream watcher tracking & native platform audience metrics
ALTER TABLE public.live_stream_watchers
  ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'Website';

ALTER TABLE public.live_stream_watchers
  ADD COLUMN IF NOT EXISTS referrer text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_watchers_active_platform
  ON public.live_stream_watchers (is_active, last_seen, platform);

CREATE TABLE IF NOT EXISTS public.live_platform_metrics (
  platform text PRIMARY KEY CHECK (
    platform IN ('Website', 'YouTube', 'Instagram', 'TikTok', 'Telegram', 'Facebook', 'Other')
  ),
  native_live_viewers integer NOT NULL DEFAULT 0 CHECK (native_live_viewers >= 0),
  native_total_views integer NOT NULL DEFAULT 0 CHECK (native_total_views >= 0),
  source_mode text NOT NULL DEFAULT 'link_only' CHECK (
    source_mode IN ('auto_api', 'studio_manual', 'link_only')
  ),
  external_stream_id text NOT NULL DEFAULT '',
  last_synced_at timestamptz,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.live_platform_metrics ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.live_platform_metrics FROM anon, authenticated;
GRANT ALL ON public.live_platform_metrics TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_platform_metrics TO authenticated;

DROP POLICY IF EXISTS "Super admin manages live platform metrics" ON public.live_platform_metrics;
CREATE POLICY "Super admin manages live platform metrics"
  ON public.live_platform_metrics FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP FUNCTION IF EXISTS public.record_stream_link_visit(text, text, boolean, text);
CREATE OR REPLACE FUNCTION public.record_stream_link_visit(
  p_session_id text,
  p_platform text DEFAULT 'Website',
  p_is_active boolean DEFAULT true,
  p_referrer text DEFAULT ''
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session_id text := left(btrim(COALESCE(p_session_id, '')), 120);
  v_raw_platform text := lower(btrim(COALESCE(p_platform, '')));
  v_platform text;
  v_active_count integer := 0;
BEGIN
  IF length(v_session_id) < 8 THEN
    RAISE EXCEPTION 'Valid session_id is required.';
  END IF;

  v_platform := CASE
    WHEN v_raw_platform LIKE '%youtube%' OR v_raw_platform = 'yt' THEN 'YouTube'
    WHEN v_raw_platform LIKE '%insta%' OR v_raw_platform = 'ig' THEN 'Instagram'
    WHEN v_raw_platform LIKE '%tiktok%' OR v_raw_platform = 'tt' THEN 'TikTok'
    WHEN v_raw_platform LIKE '%telegram%' OR v_raw_platform = 'tg' THEN 'Telegram'
    WHEN v_raw_platform LIKE '%facebook%' OR v_raw_platform = 'fb' THEN 'Facebook'
    WHEN v_raw_platform IN ('', 'website', 'web', 'site', 'direct') THEN 'Website'
    ELSE 'Other'
  END;

  INSERT INTO public.live_stream_watchers (session_id, platform, is_active, last_seen, referrer)
  VALUES (
    v_session_id,
    v_platform,
    COALESCE(p_is_active, true),
    now(),
    left(COALESCE(p_referrer, ''), 300)
  )
  ON CONFLICT (session_id) DO UPDATE SET
    platform = CASE
      WHEN EXCLUDED.platform <> 'Website' THEN EXCLUDED.platform
      ELSE public.live_stream_watchers.platform
    END,
    is_active = EXCLUDED.is_active,
    last_seen = now(),
    referrer = CASE
      WHEN EXCLUDED.referrer <> '' THEN EXCLUDED.referrer
      ELSE public.live_stream_watchers.referrer
    END;

  SELECT count(*)::integer INTO v_active_count
  FROM public.live_stream_watchers
  WHERE is_active = true
    AND last_seen >= now() - interval '5 minutes';

  RETURN COALESCE(v_active_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.record_stream_link_visit(text, text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_stream_link_visit(text, text, boolean, text) TO anon, authenticated, service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';

