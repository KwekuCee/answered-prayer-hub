# Live attendance and automatic platform imports

## Current dashboard
Website attendance comes only from attended registration records with valid special codes. Repeated code/session records are deduplicated. Counts refresh every 15 seconds and are scoped to the selected program. External shared-link check-ins are displayed separately from native viewer counts; opening a shared link cannot reveal the audience watching inside a social app.

## Separate live database
The preview database has no `online_registrants` table and only the basic `live_participants` columns. No preview database changes were applied. The live database must supply the existing application contract:
- `online_registrants`: registration ID, program ID, issued unique access code, attended flag, verified connection timestamp and connected platform, plus the existing registration fields.
- `live_participants`: program ID, viewer key, platform, source type, online registrant ID, access code, and joined timestamp.
- `verify_online_access_code`: validate the issued code on the server, record attendance idempotently for the active program, and return the matched registrant. Guest-supplied codes must never be treated as verification.
- Protected Super Admin SELECT access to attendance and authenticated role validation for administrative changes; safe public entry points rather than public access to the registration directory.

The repository's historical online-attendance migration is a reference for field names, not an instruction to apply it blindly: its public participant-recording function and administrative permissions need review against the live database's current policies before deployment. Do not overwrite existing data or weaken policies.

## Automatic native platform counts (pending)
The owner will supply broadcast URLs on the event day. Supported authorized account access is also required. No import is enabled until those are supplied and the relevant official API is verified. Do not scrape social pages or invent counts.

Native APIs often expose *current concurrent viewers*, whereas special-code attendance is *cumulative checked-in people*. Display these as different metrics. Summing concurrent samples over time does not produce total attendees, and summing audiences across platforms cannot establish unique people without a common verified identity. Missing, unavailable, disconnected, or failed platform metrics must be shown as unavailable, never zero.

Run imports only on the live server, keep credentials out of the browser, verify Super Admin access before returning reports, and store timestamped program/platform observations if historical reports are required. The supported integrations and any required database changes can be completed after the stream URLs and account access are confirmed.

## Selected platforms and verified references
- YouTube: the official video resource exposes `liveStreamingDetails.concurrentViewers` for eligible active broadcasts. This is a concurrent metric, not cumulative unique attendance. Reference: https://developers.google.com/youtube/data/reference/rest/v3/videos
- Instagram/Facebook: Meta Insights requires authorized account access and the relevant permissions. Instagram insights may be delayed up to 48 hours and missing metrics are not zero. Live concurrent support must be checked for the exact account and broadcast. References: https://developers.facebook.com/documentation/instagram-platform/insights and https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights
- TikTok: the official Display API documents profile and uploaded-video endpoints, not a LIVE viewer-count endpoint. Do not substitute uploaded-video views for live attendance. Any additional authorized LIVE service requires separate capability verification. Reference: https://developers.tiktok.com/docs/en/display-api-overview

Full saved-record validation is blocked on the separate live database and a Super Admin session there. The public preview check-in screen rendered without runtime errors, and nine focused attendance/check-in/dashboard tests passed; those tests use controlled fixtures, not live account imports.
