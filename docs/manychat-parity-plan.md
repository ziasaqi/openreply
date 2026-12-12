# Plan: ManyChat features on top of OpenReply (Zia's fork)

Written 12 Dec 2026 from a read of `main` at 553bd17. Nothing here is built yet.

## What OpenReply already does

| ManyChat feature | OpenReply today | Where |
| --- | --- | --- |
| Comment → DM on a post, any post, or "next reel" | Yes | `lib/queue/dm-worker.ts` `processComment`, `lib/automation/attach-next-reel.ts` |
| Comments on ads (ad made from a post) | Yes | `originalMediaId` in `ProcessCommentJob` |
| DM keyword trigger, incl. text replies to Stories | Yes | `processMessage` |
| Opening DM with a button, link sent after the tap | Yes | `openingDm*` fields, `processPostback` |
| Follow gate ("follow me first", checked with `is_user_follow_business`) | Yes, since migration `20260724170000_add_follow_gate`; re-checks at +20 s and +40 s because Instagram is slow to report a new follow | `processPostback`, `lib/meta/client.ts` `getUserFollowStatus` |
| Public reply under the comment, with variations | Yes | `publicReply*` |
| Up to 2 link buttons, tracked clicks and CTR | Yes | `lib/tracking/*` |
| Follow-up message after a delay | Yes | `processFollowUp` |
| `{username}` personalisation | Yes | `lib/tracking/message.ts` |
| Live inbox (reply inside the 24 h window) | Yes | `app/(dashboard)/inbox` |
| Logs, templates, multi-account, team roles | Yes | |

Gaps in the follow gate versus ManyChat:
- It **fails open**: if Instagram doesn't return a follow status, the link is sent anyway. Add a per-campaign "strict" switch that re-prompts instead.
- The toggle is easy to miss: it's labelled "a follow requirement first" inside the DM section of the campaign builder.

## Why it's fast

Instagram pushes each comment to OpenReply's webhook (`app/api/webhook/route.ts`). The route writes one row and drops a job on a Redis queue (BullMQ). An always-on worker (`worker/dm-worker.ts`, 5 jobs at once) picks it up within milliseconds and calls Meta's API directly. No polling (the 5-minute poll is only a safety net for missed webhooks) and no shared queue with other customers: it's your own server and your own queue.

What can still slow it down:
- The worker isn't running, or runs on a host that sleeps.
- `COMMENT_DM_MAX_PER_HOUR` is set, which deliberately paces DMs.
- Follow checks: Instagram itself takes roughly 20 to 70 s to report a new follow. No tool can skip that.

## What's missing, in build order

1. **Strict follow gate + contacts (CRM).** A `Contact` per person who interacts (IGSID, username, first seen, last message time so we know the 24 h window, follows yes/no). Tags and custom fields on contacts. Everything below needs this.
2. **Flow engine.** Replace the one-campaign form with multi-step flows run by the same worker. Steps:
   - send message: text, image/video, up to 3 buttons, quick replies, card carousel
   - wait for reply / collect input (email, phone, free text, with validation and retry)
   - condition: follows? has tag? field value? replied?
   - randomizer (A/B split with stats)
   - delay (smart delay, respects the 24 h window)
   - actions: add/remove tag, set field, notify Zia, call a webhook, stop automation
   Per-contact state is stored in Postgres; delays are delayed queue jobs, so it stays instant.
3. **Visual flow builder** in the dashboard (nodes and arrows), plus per-step stats (sent, opened, clicked, dropped).
4. **More triggers:** Story mentions, ig.me ref links and QR codes, ice breakers (conversation starters), welcome message and default reply, keywords on Live comments.
5. **Human takeover:** pause automation per contact from the inbox, auto-resume after N hours, assign conversations to team members.
6. **Broadcasts and sequences:** send to a tag or segment, limited to people inside Instagram's 24 h window (Meta's rule; it applies to ManyChat too).
7. **Integrations:** outgoing webhooks, Google Sheets rows for collected emails, an optional Claude step that answers questions from Zia's own notes (text only).

Not copied: ManyChat's name, branding or interface design. Features and workflows only.

## Running it

Needs a public HTTPS URL, PostgreSQL, Redis, the always-on worker, and an Instagram connection (your own Meta app, free but needs app review for other users; or Zernio, paid). See `docs/setup.md`. Nothing sends until a campaign is switched on.
