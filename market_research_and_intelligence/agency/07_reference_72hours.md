# 07 — Second reference account: @you.have.72hours, what its 12 reels do (2026-11-23)

**Why this exists.** The user named a second account ("very good story line and the hook is amazing ... the style is different but we can
learn from it"). All 12 of its reels were ingested with `tools/reelkit` (direct reel links worked; the profile cannot be listed) into
`research/reels/h72-<id>/` (gitignored, third-party media). Each was read by me, by looking at a one-frame-per-second sheet, every frame of
the first 3 s and the first second tiled, plus a local Whisper transcript. Per-reel notes: `research/reels/h72-<id>/REVIEW.md`; the hook
comparison sheet is `research/reels/_h72/hooks.png`. Downloading from Instagram is against its terms (ADR 0018, the user chose it).
**Structure only: none of their scripts, text, art or prompts are copied into the repo.** Compare with [05](05_reference_account.md), the
pixel-art account.

## Who it is (only what the profile and the reels show)

- 54.2K followers, bio "72 hours. You decide what happens. Comment to vote", a "Survivor's Pass" sold through a store link. Twelve reels, big
  views (4M down to 32K).
- **It is also a product page for a Claude-based method.** One of the 12 (145K views) is an ad: it claims 7M views and ~48K followers in one
  week on a new account, "no camera, no editing app", every episode "built by Claude Code, from a script", and sells a bundle (a 25-page
  playbook, two Claude skills, real project files; $49 for the first 50 buyers, then $79) via a comment keyword. These are **their claims,
  not verified**. If true, they run a pipeline close to ours, and they are a direct competitor to what the agency will offer.
- Three series in one account, one hero. Reading the profile grid oldest to newest: **Noah**, a 5-part 2D series (4M, 2.2M, 1.1M, 890K,
  481K), then the ad, then **The Exam**, a 5-part 3D series (521K, 57K, 50.8K, 32.4K, 36.8K), then **The Bunker**, part 1 of a new 3D series
  (808K). The pin is the Noah Part 1.
- Everything has the same brand frame: "72 hours", a countdown, "you decide".

## What the 12 have in common

1. **Second-person survival game.** The viewer is told what he would face and is asked to choose. Every episode ends on a binary choice.
2. **A clock is always visible.** A persistent 72-hour countdown or a chip row (hour / water / food / outside) sits at the top. Time jumps
   between scenes are shown in the clock rather than explained.
3. **Narration or dialogue is the carrier, captions are the visual.** All reels have word-synced captions at the lower third, 2-4 words at a time,
   white with one colour word, and a different caption colour per speaker in the dialogue series.
4. **A hero in an orange beanie and gold jacket** with a dot-eye face; a faceless crowd. Same hero in 2D and 3D, so the brand holds across styles.
5. **No people drawing problem solved by design**: round heads, simple faces, props as the actors (door lever, flashlight, radio, key,
   phone).
6. **Loudness is -14.1 LUFS in 11 of 12** (one at -14.4). This looks like platform or export normalisation; I could not tell which.
7. **Long.** Durations 29 s (the ad) to 177 s, median about 84 s. These are not short reels: 4 of the 12 are over 90 s and only 2 are under 60 s.
8. **Every reel ends with a cliffhanger plus a comment ask** and says who decides ("the majority writes part N").
9. **Resolved vs open.** Only the Noah finale and the Exam finale resolve; each still ends on a question to the viewer.

## The hook: formula, and what separated 4M from ~35K

Frame-by-frame, the first second:

- **The 4M reel (Noah 1).** A situation image at 0.0 s (a phone lighting up with an emergency alert in a shopping trolley), a caption already on
  screen at 0.0 s, and a **rule with an instruction against instinct** spoken in the first four seconds ("if X happens while you are in Y, do
  not do the obvious thing"). Colour: one alarm red. The first beat is a visual event within 0.5 s (screen lights up), a rack-focus snap at
  ~1.8 s, a hard cut to the lead by ~3.3 s. It promises *insider knowledge*, not a story. It works with the sound off.
- **Parts 2 to 5 of Noah (2.2M, 1.1M, 890K, 481K).** A one-icon first frame (door lever, flashlight, key, shelf), a red "PART N - TITLE" badge
  at 0.4 s, the sentence "yesterday most of you chose X" built word by word, and a **red rubber-stamp** of the winning option slamming in at
  ~2.7-3.0 s. The previous cliffhanger's picture is the first frame. The viewer's own vote is the hook.
- **Bunker 1 (808K).** In the middle of the action at 0.0 s: a first-person run to a storm shelter, a caption per second ("get in the bunker",
  "wait, the door won't close", "grab the handle, pull"), a "NEW SERIES" badge. A 3D shot with a stakes sentence per second.
- **Exam 1 (521K).** Classroom POV, a time/room card, "pencils down!" Strong but nothing on screen at 0 s says what is wrong.
- **Exam 2-5 (57K, 50.8K, 32.4K, 36.8K).** The first frame is a phone or door close-up with **a generic result card at 0.4 s** ("PART N -
  RESULTS / YOU VOTED / [option] / WON"), then dialogue that starts mid-conversation. There is no "yesterday" sentence, no stamp, no stakes
  in words, and the card is identical every time (the pop-up is a template, the hook is not).

So what the high performers do that the low ones do not (what I can see; the numbers cannot prove cause):

- a **concrete rule or stake in words and text in the first 3 s**, not a UI card;
- a **single physical object** as the first image;
- a **visual event before the first second is over** (light on, screen changes, hand enters);
- the **last cliffhanger image reused as the first frame** of the next part;
- a **stamp-slam** of the choice at ~3 s, a second hook moment inside the 3 s.

**Confounds, so we do not over-learn.** (a) Reach decays with part number for a normal reason: only watchers of the previous part return.
Noah halves each part (4M, 2.2M, 1.1M, 890K, 481K), and Exam falls by a factor of 9 after part 1 (521K to 57K), a much steeper drop.
(b) The Exam parts 2-5 also change the format to 3D dialogue with no narrator, different from the 2D narrated series that gets a bigger base.
(c) The profile's view figure is a snapshot, not retention. (d) Whether the pin or any paid boost helped is unknown.

## Series mechanics

- **Vote loop.** Each episode ends with a binary choice and a one-word comment instruction ("comment open or shut"); the majority wins; the
  next episode opens by reading the result back ("yesterday, most of you chose..."). The 3D series uses lettered options and a "YOU VOTED /
  WON" result card instead. The loop turns a comment into a vote and a next-day return reason.
- **Cadence.** One episode a day (the sequel text says "yesterday"). The ad says the account is a week old with 7M views; the profile
  shows only 12 reels, so a single viewer can finish the whole series.
- **Continuity is visible state**, not just plot: the HUD row (hour, water, food, outside) changes between episodes (hour 04/72, 08/72,
  24/72; food LOW), so a viewer who has not seen part 1 still reads "time is passing, supplies are dropping".
- **A recurring object per episode** (door lever, flashlight, key, shelf, radio) becomes the icon in the first frame and in the stamp.
- **Voice as the monster.** Parts 3-5 add a rule on the radio (a warning about trusting unknown voices) that pays off in the finale, a
  planted rule with a delayed payoff; the radio doubles as exposition.
- **The ending asks for a comment, the pin sells the method** (the studio ad), the funnel is the same as the agency idea: a comment
  keyword triggers a link.

## Effects toolkit (all 2D/3D motion graphics that code can make)

| Device | Where | Note |
|---|---|---|
| Word-synced lower-third captions, 2-4 words, one coloured key word | all | Per-speaker colour in the dialogue series |
| Stamp slam (rotated, red, slight flash) | Noah 2-5 | The vote result as a shape |
| Result card with a "WON" tag | Exam 2-5 | Template |
| Persistent top HUD that changes state | Noah 2-5 | Doubles as continuity |
| Big countdown card, then ticking clock | Noah 1, Exam, Bunker | A clock that runs in real seconds in a corner chip |
| Rack-focus blur transitions, push-ins, shallow-depth blur | Noah | Cheap in vector, strong feel |
| Torch cone sweep reveal | Noah 3 | Darkness + one lit thing |
| Whiteflash + debris + shake | Noah 1, Bunker | One hit per film |
| Callout chips pinned to objects ("NO WINDOWS", "+12 L WATER") | Noah | Replace a diagram |
| Cross-section / map diagram | Noah 1 | Explains a rule without a person |
| Phone, radio, monitor, note-card screens | all | The UI as the stage; typed text animation |
| Quoted italic caption + ring around the speaker for an unseen voice | Noah | Cheap dialogue |
| Face morph on a single body (4 identities in 4 swaps) | Noah 5 | Reveal device |
| Split-screen end card, two options, one-word comment | Noah | The vote |

**Sound.** I could not listen to anything (Whisper only), so I cannot report music, risers, hits, ambience or voice treatment. What I can
say: a single narrator at **210-273 words a minute** in Noah (very fast, spoken as one stream with 1-3 short pauses), dialogue reels at
116-190 wpm with different voices, a flat -14.1 LUFS everywhere, and a radio and knock motif implied by the pictures (sound rings drawn
at the door and radio). Treat the sound design as **unknown** and have someone listen.

## What it means for us

Marked **P** = supported by their numbers (still one account, confounded) and **S** = our speculation.

**For the pixel_mascot one-off reels (35-45 s, no series):**
1. **P: open with a rule or stake as text at frame 0, plus one physical object as the first image.** The 4M hook is exactly that. Our pixel
   reels already put a number in frame 1; add an instruction or a counter-intuitive claim in the first sentence.
2. **P: a second hook beat at about 3 s** (their stamp). A text stamp of the key claim slamming in at ~3 s is cheap to code. Fits a pixel font.
3. **S: a persistent HUD row** (hour / supply / outside) is a good "readout slot" for the pixel mascot; the pixel reels already use one number as
   a spine, so this is an extension, not a new thing.
4. **S: a visible event inside the first 0.5 s** (screen lights up, a hand enters, a flash). Their hook shows it; ours should be checked
   frame by frame in the first 15 frames.
5. **S: lead with an object that acts**, like their lever and flashlight, and the mascot-object grammar from 05 supports it.

**For our story reels (episodic, our own subject):**
6. **P: the vote-recap hook ("yesterday you chose...")**, reused as an opening card and a stamp, is the strongest repeating opener in the
   set (four parts, 2.2M to 481K). Needs a story with real forks and a way to read the votes; we have neither yet.
7. **P: end every episode on a binary choice, one-word comment.** Every one of the 12 does it. Cheap to adopt as an end card and a final
   spoken line.
8. **S: visible state between episodes** (a HUD whose numbers change) so a new viewer catches up from the first frame.
9. **S: plant a rule early, pay it off late** (their voices rule). A cheap way to give a long story a spine.
10. **S: a recurring icon object per episode** that is the first image and the stamp.
11. **S: do not make a result card the hook** (Exam 2-5 are the weakest of the series). If we use a card, put the stake in words next to it.
12. **S: length.** Their 80-177 s reels still got millions. We should not assume short is better for the story reels; only the hook must
    be fast.

**What does not transfer**
- Their live-action-like 3D POV classroom and the bunker. We have no 3D character pipeline that holds; the 2D flat-vector (Noah) look is
  closer to what code can make, but still not the pixel style the user has chosen for one-offs.
- The paid product loop (the comment-keyword to a store link) is a business decision, not a craft one; and their method claim (Claude Code
  from a script) means a competitor already sells it.
- Multi-voice dialogue in 3D needs per-character voices and lip movement we do not have.
- Their pace of one reel a day with a 100-second narrator needs a voice stack we are not shipping (VoiceStudio is ~15x slower than real time
  and the default voice is non-commercial).

## Sampling limits

12 reels, one account. View counts are profile snapshots on 2026-11-23, with no retention, share, comment or follower-gain data, and no
posting dates (I inferred the order from the profile grid and the "yesterday" wording). Part-number decay, format change (2D vs 3D)
and any promotion are mixed together. I did not listen to the audio. reelkit's shot detector undercounts caption-per-beat swaps, so the
"41 shots" type numbers are floors. Whisper was fine on the narrated reels but produced lowercase unpunctuated blocks with no sentence
timings on two dialogue reels (Exam 4 and 5) and garbage text after ~78 s on Exam 2; I did not use those parts. The 1 fps sheet is capped
at 100 frames, so the last 77 s of the 177 s Noah finale were read from the transcript and four timeline stills.
