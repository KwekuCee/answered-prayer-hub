# Security and database review
- [ ] Add branded church administrator inviter alerts and daily attendee summaries.
- [ ] Activate and verify church email delivery (requires database approval, Resend credentials, and verified sender).
- [x] Add church assignment in the Super Admin administrator list; four saving tests pass.
- [ ] Verify church assignment with a real Super Admin session (blocked: preview has no session for the requesting account).
- [x] Run quick security, dependency, and database consistency checks.
- [x] Start the requested deeper security scan.
- [ ] Prepare a complete, repeatable corrective schema and a findings report.
- [ ] Validate the schema and permission rules without changing production data.
# Mobile app and attendee alerts
- [x] Unify mobile navigation, remove decorative overlays/sparkles and duplicate testimony entry.
- [ ] Make home-screen installation safe and verify public pages on mobile/desktop.
- [ ] Activate church-scoped attendee emails using the Vercel sender (blocked: Vercel-only confirmed; needs an authenticated sending endpoint and external database setup).

- [ ] Check supplied Vercel domain for a callable email sender (the supplied address is a website, not an endpoint).
