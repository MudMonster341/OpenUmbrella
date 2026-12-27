# 09 — Scheduling and automating Instagram Reels (2026-11-24)

**Why this exists.** The user: "then automated posting", and "I have logged in into my Instagram on the web, what
now". One Haiku `market-researcher` report; several Meta help pages returned only their titles, so the points
marked unverified need checking on the user's own account.

## Ranking for one creator, 1-2 reels a day, zero budget

1. **Instagram's in-app scheduler.** Official and free: create the Reel, choose to schedule it. Reportedly up to about a
   month ahead (secondary source). Whether a personal account gets it is conflicting; a Creator/Business account does.
2. **Meta Business Suite (desktop).** Official and free; schedules posts, stories and reels; needs a business portfolio
   holding the account. Cover, caption and first-comment options not verified. Meta notes a scheduled post can miss
   its time.
3. **Buffer Free.** Official login connection; 10 scheduled posts per channel; first comment is paid only; whether
   Reels work on Free is not confirmed. Metricool Free: 20 posts a month. Later has no free plan.
4. **Our own Graph API publisher.** Official and free, needs a professional account, a Meta developer app and the
   `instagram_business_content_publish` permission, a token the user creates, and the video at a public URL that
   Meta fetches. There is no schedule parameter: our runner would publish at the time. Containers expire after 24 h.
   Meta's pages disagree on the cap: 100, 50 or 30 API posts per 24 h; `GET /<IG_USER_ID>/content_publishing_limit`
   reads the real quota. High setup effort.
5. **Browser automation of the logged-in web session: no.** Meta's terms allow programmatic access only through its
   APIs; scripted clicking on Upload likely breaches them and risks the account.

## For us

- Now: `tools/ship/ready.py` makes the folder; the user uploads it and schedules it in the app or Business Suite.
- Later (milestone P1): if the user wants it, the Graph API route, with the token and the app created by the user,
  and a public host for the file (a cost or a setup step not yet chosen).
