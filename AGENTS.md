# Database deliverables
- Treat `my_all.sql` as the consolidated corrective schema; validate it in an isolated database before delivery because historical SQL files contain conflicting policies.
- Public registration must use validated entry points and safe directory projections; administrative authorization belongs in protected roles and church-scoped database policies.
- Administrator church assignment updates only the selected profile's church and requires a returned saved row before showing success; database policies remain authoritative.
- Church administrator email alerts use a server-only outbox and verified account recipients joined through protected roles and church assignments; this prevents arbitrary recipient injection and cross-church leakage.
- Mobile public navigation is shared in the app shell; dashboard navigation remains separate so protected workflows keep their own controls.
- Home-screen support is manifest-only; retain the previous worker URL as a one-release cleanup and never register app-shell workers in preview.

- Derive live attendance summaries from authoritative code registration records and deduplicated external check-ins; keep native platform analytics distinct to avoid inflated totals.
