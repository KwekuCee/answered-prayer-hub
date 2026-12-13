-- Automatic cross-platform live stream watcher tracking & native platform audience metrics
BEGIN;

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
