# Programs Email & Automatic Forwarding (`programs@kolebustandsinworship.online` -> `semefatetteh@gmail.com`)

Any message or reply sent to `programs@kolebustandsinworship.online` can be automatically copied/forwarded to `semefatetteh@gmail.com`.

## What is already configured in the codebase
1. **Outbound copy & Reply-To (`supabase/functions/_shared/email-forwarding.ts`)**:
   - All church alerts and inviter notifications (`church-email-alerts` and `send-inviter-email`) set `reply_to` to `PROGRAMS_EMAIL` (`programs@kolebustandsinworship.online`) and automatically include `PROGRAMS_FORWARD_EMAIL` (`semefatetteh@gmail.com`) whenever `programs@kolebustandsinworship.online` is a recipient.
2. **Inbound Webhook Forwarder (`supabase/functions/inbound-email-forward/index.ts`)**:
   - Verifies Resend Svix webhook signatures (`RESEND_WEBHOOK_SECRET`, fail-closed).
   - Listens for `email.received` events addressed to `programs@kolebustandsinworship.online`.
   - Fetches the complete received email via Resend's Receiving API and forwards a formatted copy to `semefatetteh@gmail.com` with `reply_to` preserved for the original sender.

## Required External Setup (Domain DNS + Resend / Cloudflare)
Because receiving emails sent from external providers (Gmail, Outlook, Yahoo, etc.) to `@kolebustandsinworship.online` happens over DNS/MX outside the web app runtime, enable one of the two routes below on `kolebustandsinworship.online`:

### Option A: Resend Receiving + `inbound-email-forward` Edge Function (Recommended)
1. Deploy the edge function:
   ```bash
   supabase functions deploy inbound-email-forward
   ```
2. Set the Supabase Function Secrets (Project Settings -> Edge Functions -> Secrets):
   - `RESEND_API_KEY`: Your Resend API key
   - `RESEND_FROM_EMAIL`: Verified sender on your domain (e.g. `programs@kolebustandsinworship.online`)
   - `RESEND_WEBHOOK_SECRET`: Signing secret (`whsec_...`) from Resend Webhooks
   - `PROGRAMS_EMAIL`: `programs@kolebustandsinworship.online`
   - `PROGRAMS_FORWARD_EMAIL`: `semefatetteh@gmail.com`
3. In **Resend Dashboard -> Domains -> `kolebustandsinworship.online` -> Receiving**, enable **Receiving** and add the MX DNS records provided by Resend to your domain registrar.
4. In **Resend Dashboard -> Webhooks**, add a webhook endpoint pointing to:
   `https://<your-project-ref>.supabase.co/functions/v1/inbound-email-forward`
   Subscribe to event: `email.received`.

### Option B: Cloudflare Email Routing (If DNS is on Cloudflare)
If your domain uses Cloudflare DNS and you do not use Resend Receiving:
1. Open Cloudflare Dashboard -> **Email -> Email Routing -> Routing Rules**.
2. Create a custom address: `programs@kolebustandsinworship.online`.
3. Set Action to **Send to an email**: `semefatetteh@gmail.com` (and verify `semefatetteh@gmail.com` as a destination address).
