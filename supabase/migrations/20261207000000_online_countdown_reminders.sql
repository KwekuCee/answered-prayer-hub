-- Online attendee countdown reminder delivery logs (10, 8, 6, 4, 2, 1 days before program)
BEGIN;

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

COMMIT;
NOTIFY pgrst, 'reload schema';
