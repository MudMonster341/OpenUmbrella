# 05 — The reference account the user chose: what its reels do (2026-11-22)

**Why this exists.** The user rejected all three of our one-off look candidates ("all the animatiosn are horrible") and
named one Instagram account as the reference. Three of its reels were ingested with `tools/reelkit` (single reel links
work with yt-dlp; the profile does not). Each was read by a Haiku `reel-analyst`: `research/reels/s8bit-1..3/`
(gitignored; third-party video). I looked at a frame sheet myself. **Structure only: no art, text, prompts or
layouts of theirs are copied into this repo.**

## Who it is (Haiku `market-researcher`, sourced, not spot-checked)

- It is the showcase account of a **paid product**: an "animated shorts studio" app sold by a small team.
- The studio says a six-role AI crew writes, draws, scores and checks each film on the buyer's own **Claude** plan,
  and that "you never draw a pixel by hand".
- So it is a **competitor doing what our agency is built to do**, and it suggests the bar can be reached with
  Claude-made code. That is the studio's claim, not verified.
- The account is about six weeks old (first reels mid-October 2026). Its reach figures are self-reported.
- **Rights:** AI-made output sold through a product. Treat it as a reference for structure and craft level only.

## What the three reels do

All three are 720x1280 at 30 fps, about 32-36 s long, and about -14 LUFS with no silences. They cover a liver
regrowing, a knuckle crack, and a hearing-range test.

1. **No people.** The hero is **one object or organ with a tiny face**: two dot eyes, sometimes a mouth.
   - The face system has about five expressions, and that carries the emotion.
   - This avoids the human body, which is the part every one of our attempts has failed on (FEEDBACK rows 2026-11-14,
     11-16 and 11-22).
2. **One subject, centred, on a dark textured ground.** Saturated, limited colour and a soft glow around the hero.
   Fine pixel density, not chunky blocks.
3. **One number is the spine.** One readout sits in one fixed slot and changes per beat (a percentage, a clock, a
   frequency). It uses a pixel font with the key word in a highlight colour.
   - The number is in frame 1, and the hook reads with the sound off.
4. **Motion is spent on changes, not on holds.**
   - The camera is static or slow: a push-in, a dolly, a zoom.
   - Sprites move as rigid parts or change expression.
   - Big motion lands on the cuts: a burst, a whip, a split. The holds between beats are quiet.
   - Our candidates did the opposite. They had constant camera drift and bodies moving all the time.
5. **Structure:**
   - a hook with a number and a question;
   - a mechanism in 3-4 steps, the readout ticking each step;
   - one surprise or evidence beat;
   - a soft ask at the end (try it on someone, share).
   - There is no part badge: each reel ends there, which is the user's "one-off" mode.

## Not established

From stills only, these are not established:
- whether the motion is animated on 1s or 2s;
- the exact palette size and pixel grid;
- whether there is narration, and whose voice;
- the music;
- word sync.

The analysts could not decode video motion or listen to the audio.

## Fifteen reels (2026-11-22, the user asked for 10-15)

**Sources and reads:**
- s8bit-1..3 come from Instagram (720x1280, 30 fps, with audio).
- s8bit-4..15 come from the account's YouTube Shorts mirror (1080x1920, 60 fps). yt-dlp can list a YouTube channel,
  which it cannot do for an Instagram profile.
- Four Haiku analysts read three reels each.
- `tools/reelkit/style_measure.py` measured all 15: `research/reels/_style/MEASURE.md`, plus a frame sheet,
  `sheet.png`.
- **Sampling bias:** most of the YouTube picks are low performers (190-2,200 views), against 85k-210k likes on
  s8bit-1 and s8bit-2. They show the house style, not necessarily what wins.

**Measured** (confidence in brackets):
- **One art grid in every reel: 360x640 art pixels**, scaled 2x or 3x with nearest-neighbour (high). This is far
  finer than our candidates' chunky blocks.
- **Drawn on 1s, with constant small ambient motion** (medium). The median hold is 1 frame. Parallax, particles and
  shimmer keep it alive even in "still" beats, so it never freezes.
- **The camera is essentially static** (low-medium). The global shift median is 0 px. Moves are occasional push-ins
  or descents, and most motion is local.
- **Few hard cuts** (medium): 0-14 per reel, with 42 an outlier. There is a recurring big cut near 22-25 s (the
  payoff).
- **No narrator** (high, on the 3 reels that have audio). Whisper heard 0 words: music and sound effects only, about
  -14 LUFS. All the telling is on-screen text.
- **No fixed palette** (medium). A shared dark navy, indigo and brown base, with a different accent per reel. Glow
  is used sparingly.

**Read from frames, consistent across all 15:**
- **The hero is an animal or an object, never a person:** a sloth, hummingbird, woodpecker, cat, whales, a robot,
  an ear, a magnet, popcorn, a phone. It has simple eyes, and often brows or a mouth for expression. It is centred
  and on screen from frame 1.
- **Rich, hand-detailed settings:** bark, brick, portholes, tiles, ocean. Depth comes from overlap, shading and
  parallax layers.
- **A fixed layout:**
  - the caption sits at the top in a white pixel font, with one key word in yellow or orange, swapped whole per
    beat;
  - the hero is in the middle;
  - one readout or state slot sits lower down and changes in place: a day count, a rate, a temperature, a gauge,
    on/off lamps.
- **Structure, about 32-34 s:**
  - a hook in 0-3 s: a number contrast, a stakes clock, a question or a pattern interrupt; it reads with the sound
    off;
  - setup;
  - three or four escalation steps, each moving the readout;
  - a payoff cut at about 22-25 s;
  - an application or recap;
  - an end of a question, a choice, a tag-a-friend line or a loop to frame 1.
  - No part badge.

**Why ours failed, concretely:**
- We drew people, which they never do.
- Our art was half their resolution or worse: A6 and C were 180 px wide against their 360.
- Our camera drifted all the time, against their static camera with ambient life.
- Our scenes were empty, with no texture, props or light accents.

## What it means for us

- **Change the method, not the renderer.** Drop human figures from one-off reels. One mascot object per reel, with a
  dot-eye face, a readout slot and a beat structure. Code draws exactly this kind of thing well.
- A candidate built to this grammar, with **our own** subject, palette and font, is the next test. Code drawing is the
  thing on trial: if it fails the user's eye, the next options are artist-made assets or no characters at all.
- **reelkit faults found** (ROADMAP A23):
  - the shot detector undercounts scene changes on this kind of pixel art (8 detected against 11 or more read);
  - the reported median shot length disagreed with `shots.json` (2.12 s against 2.045 s).
