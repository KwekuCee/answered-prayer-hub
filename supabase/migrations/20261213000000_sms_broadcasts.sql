-- Automated BMS SMS Link Broadcasts & Delivery Logs
BEGIN;

DROP TABLE IF EXISTS public.whatsapp_messages;
DROP TABLE IF EXISTS public.whatsapp_broadcasts;

CREATE TABLE IF NOT EXISTS public.sms_broadcasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message_template TEXT NOT NULL,
  target_link TEXT NOT NULL,
  sender_id TEXT NOT NULL DEFAULT 'KSW2026',
  provider TEXT NOT NULL DEFAULT 'bms_sms',
  total_recipients INTEGER NOT NULL DEFAULT 0,
  successful_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  church_id UUID REFERENCES public.churches(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'processing', 'completed', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.sms_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id UUID REFERENCES public.sms_broadcasts(id) ON DELETE CASCADE,
  attendee_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  attendee_name TEXT,
  phone_raw TEXT NOT NULL,
  phone_e164 TEXT NOT NULL DEFAULT '',
  rendered_message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'failed')),
  provider_message_id TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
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

COMMIT;
NOTIFY pgrst, 'reload schema';
