# 08 B - Three reference accounts: engineeredwithin1, decodedtheworld, the.quiet.armory (2026-11-23)

**Why this exists.** The user gave six accounts and asked us to look at the animations before we make more test looks. This file covers three of them (the other three are in 08 A).
12 reels were ingested one at a time with `tools/reelkit` (all 12 downloaded, no failures). Each was read by looking at a 1 fps sheet, every frame of the first 3 s, a 2 s motion stretch (every native frame)
and 1:1 native crops zoomed with nearest-neighbour. Per-reel notes: `research/reels/<account>-<id>/REVIEW.md`. Frames and the overview sheet: `research/reels/_acc/` (`B_sheet.png` = one row per reel).
Downloading from Instagram is against its terms; the user chose that (ADR 0018). Media is gitignored. **Nothing from their scripts, captions or text is copied here; I describe structure and craft only.**

**Limits first (rule 4).** 4 reels per account, picked by views, all uploaded 2026-11-06 to 2026-11-22 (so very recent; the 27.9K one is 1 day old). Views are a profile snapshot, no retention data. I cannot listen:
all "sound" notes come from Whisper transcripts and loudness numbers. The periodicity test that gives the art pixel size is an estimate (the numbers tie across multiples, so 4 is "at least consistent with, and not 8").
Every "what the weak reel does differently" is a comparison of one reel with three others, **not proven cause**.

## Art pixel sizes measured (1080x1920 source)

| Account | Look | Art pixel | Art grid |
|---|---|---|---|
| engineeredwithin1 (all 4) | 3D render quantised to a grid, ordered dither, pixel-font HUD | about 4 screen px (dither cells 2 art px) | about 270x480 |
| the.quiet.armory (3 of 4; the 4th is a meme ad) | flat low-poly 3D, same quantised grid, full 1 art px dark outline | about 4 screen px | about 270x480 |
| decodedtheworld (all 4) | **not pixel art**: smooth low-poly 3D, soft shadows, depth-of-field blur | none (test flat, about 1.5 against 3.6 or more) | n/a |

So the two pixel accounts are FINER than the 6-9 px the user measured on the other viral pixel reels (06). These two are 3D renders pushed through a pixel filter; their grid is fine but the *look* works anyway because
of everything else (selective outline, few tones per material, hue-shifted shadow, dither, big readable shapes). Pixel size alone is not what makes them look finished.
**Both pixel accounts run smooth every-frame motion** (cadence test: no held frames at 60 fps for engineeredwithin1, 30 fps for the armory). They are not 8-12 fps hand-drawn sprite animation.

---

## Account 1: @engineeredwithin1

**Who it is (profile only).** 42.3K followers, bio "The engineering you never see". Posts one explainer per machine (hair clipper, radial engine, car engine, steam locomotive); hashtags include pixelart and animation2d.
A small pixel watermark of the handle sits bottom-left in every frame. No product or link was shown in what I saw. The caption claims "animation2d" while the frames behave like a 3D render (rotating parts, camera orbits): that is my reading, not their statement.

**What its reels share.**
- A fixed template: **title card with a question and one number in frame 0** ("HOW DOES A X WORK?" plus "N RPM: M ACTIONS A SECOND"), a permanent **HUD** (a REAL SPEED / n-x SLOWER chip top-left, a dial gauge top-centre, an RPM or km/h readout top-right), then
  **numbered steps (1 to 6) with a cream caption box with a barber-pole or striped border**, then a return to REAL SPEED, then the opening frame again (loop).
- The **slow-motion ladder**: the reel says the thing is "too fast to see", slows it by a visible factor (256x, 128x, 64x ... 2x) and the readout climbs as the slow-down shrinks. The viewer feels the speed come back.
- Labelled cutaways: a translucent shell over internals, thin leader lines, small caps labels, one idea per 2-4 s.
- Colour: a saturated sunset or a dark navy field, each machine part a distinct hue, hue-shifted shading, ordered dither on gradients, white-ish rim on the lit edge, particles of 1-2 art px.
- 22-38 s, 60 fps, 0-7 cuts, no speech at all (0 words in all four), -14.1 LUFS, loudness range 4-5 (more dynamic than the narrated accounts).

**What the top three do that the weak one (289K, steam locomotive) does not.** The three at 1.2-4.6M open on a title card with a question and a number, show a HUD and steps, and use labels the whole way.
The weak one has **no text at all** in 38 s: no question, no HUD, no counter, one unbroken camera move. It is the earliest-posted of the four (2026-11-13) and a different subject; it still got 289K, so "no text" is not a failure, only a weaker result. Not proven cause.

### What to take from it (for our pixel_mascot look and reels)

| # | Rule | Status |
|---|---|---|
| E1 | **Frame 0 carries a question and one number** as a boxed title ("how does X work", "N per second"), while the subject is already doing its thing behind it. All 3 top reels; the weak reel has neither. | proven by their numbers (3 against 1) |
| E2 | **Put a persistent HUD row at the top of every shot**: a mode chip (REAL SPEED / n-x SLOWER), a dial, one numeric readout that changes with the beat. | proven (3 of 3 top), our guess that it helps retention |
| E3 | **Slow-motion ladder as the structure**: at least 5 visible slow-down steps, each with a chip and a readout that moves in step; end by snapping back to real speed. | proven (3 of 3), their stake: "too fast to see" |
| E4 | **Shade every material with 3-4 hue-shifted tones plus a thin rim on the lit edge**; shadow is a darker, cooler or warmer version of the same material, never black or grey. | seen in frames; effect on views not provable |
| E5 | **Dark outline on outer silhouettes and particles only**, no lines between internal tone steps. | seen in frames |
| E6 | **Ordered (checker) dither for gradients and glows** (2 art px cells), no smooth blends. | seen in frames |
| E7 | **A hard-edged diagonal light band as the cast shadow** across one surface, and a darker hue-shifted ground shadow under big objects. This is the light and shadow our test looks lack. | seen in frames (our test was criticised for lacking exactly this) |
| E8 | **Depth by layer**: dark navy or violet backdrop, translucent casing shell, big parts in front, tiny parts behind, camera tilted 3/4 from above with slow orbits. | seen in frames |
| E9 | **Particles of 1-2 art px** (gas dots, embers, hair clippings, water dots) with a dark 1 px outline, one colour per state. Life comes from these, not from idle wiggle. | seen in frames |
| E10 | **No faces.** The only human is the back of a head. For us: either give the pixel_mascot simple, symmetric eyes that follow a fixed construction (see account 3 note) or keep faces out of this look. | our-speculation (they avoid the problem; it is the cheapest way to avoid the unequal-eyes note) |
| E11 | **Loop: end on the opening frame.** All four return to the title/scene. | seen in 4 of 4 (loop helps replays: our-speculation) |
| E12 | **Use sound as the second layer, not speech**: 0 words in all four; loudness range 4-5. | proven that speech is not required for 1.2-4.6M; what the audio actually is: unknown (cannot listen) |

---

## Account 2: @decodedtheworld

**Who it is (profile only).** 327K followers, bio "Ever wondered how things work?"; it is science and technology, and the bio shows a YouTube channel as a second home. Nothing in what I saw sells a product (no keyword CTA).
Each reel ends with a phone mock-up and a finger tap for follow, plus a "send to the friend who..." line in the caption.

**It is not pixel art.** Smooth low-poly 3D with soft gradients, soft shadows, depth-of-field blur and sun glare. Included because the user asked for these accounts and because it is the strongest storytelling structure of the six.

**What its reels share.**
- Long: 104 to 153 s, 60 fps, 2-7 hard cuts (continuous), -14.3 LUFS, 13-18 short silent gaps.
- **A relentless build chain**: the narrator takes a plain situation, adds a problem, adds a part to fix it, names the part (a small yellow tag pops up with the name), repeats 6-7 times. Each sentence has exactly one visual event.
  The shape is: "If you do X you get Y. But [problem]. So you add [part]. That's the [name]." Whisper confirms 270-490 words at 170-215 words a minute (fast).
- **Hook is a physical situation, not a statement**: a worker pulling a stone with a rope; a tired person on a stair; a huge truck with a flat. A character is in trouble in frame 0.
- **Captions in the top quarter**, white, key words bold, on a soft dark blur (no box), word by word. Callout tags (yellow on black) for numbers and names.
- **Slapstick and a final gag** (the cable-snap in a theatre frame with popcorn audience; a person face-planting). Comic text ("AAAAH!") pops.
- Ends by looping back to the opening scene while the narrator asks the viewer to follow, with a phone mock-up.

**What its top reels do that its weak one does not.** The weak one (27.9K, gas prices ending in 9/10 of a cent, posted 2026-11-22) is **a trivia question about a number, with no machine**, told through six different art styles
(neon sign, vector 1930s pump, particle brain, retro car, coin pile) and 7 hard cuts. The three strong reels (1.1M to 4M) each follow one physical object through one consistent world and add parts to it.
Caveat: the weak reel is one day old, but the elevator reel was posted the same day and has 140K likes; so age alone does not explain the gap. Not proven cause.

### What to take from it

| # | Rule | Status |
|---|---|---|
| D1 | **One physical object in one consistent world, built up one part per sentence.** Do not switch art styles mid-reel. | proven by their numbers (3 strong consistent, 1 weak mixed) |
| D2 | **Chain: problem, fix, named part.** Every sentence ends in a visible event; the name appears as a tag at the moment it is said. | proven (3 of 3 strong) |
| D3 | **Open on a character already in a physical predicament** in frame 0, not a title. | seen (3 of 3); effect our-speculation |
| D4 | **Real numbers as tags** (weight, distance, cost) where the sentence says them. | seen |
| D5 | **Slapstick beats**: a short held pose, then an action, timed to the sentence (we saw about 1 s held, then a move). Gives "life" with few frames. | seen |
| D6 | **Soft ground shadow under every figure** (blurred, grey-brown), and sun glare in a sky corner. For our look: a ground shadow ellipse under the mascot with a soft or dithered edge. | seen; our look test lacked this |
| D7 | **Caption style: bold the key word, soft dark halo, top quarter.** | seen; no proof it matters |
| D8 | **Do not reuse their length without a voice stack.** 100-150 s at 170-215 wpm needs voice generation we cannot yet do fast (VoiceStudio is about 15x slower than real time; default voice non-commercial, CLAUDE.md). | constraint, not a style rule |

---

## Account 3: @the.quiet.armory

**Who it is (profile only).** 10.5K followers, bio "What happens inside? Military tech and breakdowns." **The bio also says "Create videos like me" with a site link, so this account is a product page for a method** (flag, as the user's rule requires).
Its lowest reel (163 views, 13 s) is an ad for it: a meme with a screen recording of a chat box typing a "make me a viral video" request, a joke line "make no mistakes", an Iron Man meme still, screenshots of the account's analytics (about 4.1M views and 1.56M viewers in a few weeks, a top-reels list with 916K, 475K, 425K ...),
and "Comment KIT to get the system". The claims are **unverified**; the earlier screenshot in the same ad shows 3 followers and 1 post, so if real the growth was very fast. The audio of the ad is a rap track whose transcript is offensive; not quoted.
That is the **second competitor in this study** (07 had @you.have.72hours) selling a pipeline like ours.

**What its reels share.**
- A fixed look: flat low-poly 3D, **a 4 px quantised grid (the same as engineeredwithin1)**, a 1-art-pixel dark outline on every silhouette and inner shape, 2-3 tones per material, a translucent **green x-ray overlay** with bright rim for "what the system sees".
- Hook: **the payoff image in frame 0** (a pilot whose cockpit floor is transparent, seeing the canyon), the first spoken sentence states the surprising claim, captions start at 0.1 s with the first word gold.
- Narrated, 73-78 s, 30 fps, about 190 wpm, word-by-word captions in the lower third (white, spoken word in gold), small dark label tags with mono caps and leader lines, "SLOW MOTION" and "REAL SPEED" chips, dither dissolves between scenes.
- 0-8 cuts in 78 s (continuous camera), loudness -14.1 LUFS with loudness range 1.3-1.8 (very even, consistent with a generated voice; I cannot confirm).
- Ends back on the opening image (loop).

**What the top three do that the weak one does not.** The three explainers (523K to 1.4M) are all about **one military machine and one mechanism question** ("how does this X do the impossible thing"), told in 73-78 s.
The weak one is not an explainer at all: it is the ad. It is 13 s, with memes and screenshots, and 163 views. Not a style comparison, a content-type one. **If the ads can be posted on the same account, they die;** the account gets reach from explainers and sells in the bio.

### What to take from it

| # | Rule | Status |
|---|---|---|
| A1 | **Frame 0 shows the surprising result** (the thing being explained, already happening), and the first sentence states it as a claim. | proven by their numbers (3 of 3 strong), our speculation on cause |
| A2 | **Selective outline only: a 1 art-pixel dark line on silhouettes, no inner lines on flat fills** (or full outline, but then a darker tone, not black). | seen |
| A3 | **A translucent coloured overlay with a bright rim for "x-ray / what the system sees"** (green, rim = 1 art px). Cheap to draw, reads instantly. | seen |
| A4 | **Karaoke captions: the spoken word in an accent colour (gold), the rest white, lower third.** | seen (3 of 3 strong); effect our-speculation |
| A5 | **Small dark tag + thin leader line for each named thing**, mono caps. | seen |
| A6 | **Ground shadow: soft darker warm sand under a tank, cast long to the lower left. Sun glare star in a corner.** | seen |
| A7 | **Dither dissolve between scenes** (a checker pattern sweeping) instead of a hard cut. | seen; fits our pixel_mascot |
| A8 | **Do not put the sales pitch in the reel feed.** Their weakest reel is the pitch. Put the product in the bio and a pinned or story link. | proven by their numbers (163 vs 523K+) |
| A9 | **Eyes (our notes):** neither pixel account draws eyes, so there is nothing to copy for the "unequal eyes" problem. Rule for us: build every face on a symmetric 2-px-wide template, mirror the left eye to the right, 1 highlight px at the same corner in both, blink on a 2-frame close. | our-speculation (no reference found) |

---

## Cross-account summary

1. **Two of the three are a pixel filter over a 3D render at about 4 px per art pixel; the third is not pixel at all.** The user's 6-9 px finding (06) came from other accounts. 4 px at 1080 = a ~270x480 art grid; at our 360x640 frames that would be a grid of 90x160, i.e. 4 px per art pixel is only "fine" if our output is
   smaller than 1080 wide. Decide the grid relative to the frame (art-grid width), not the pixel count.
2. **Finish comes from light handling, not resolution.** Hue-shifted shadows, a lit-edge rim, a hard-edged cast-shadow band, dither gradients, dark selective outline, soft ground shadows and a few particles do the "depth, light, shadow, life" work the user said our test lacked.
3. **Smooth motion at 30 or 60 fps, not stepped sprites.** In both pixel accounts every frame changes; "life" is the camera and the parts moving, plus particles and rings.
4. **The strongest repeated hook is: frame 0 = a question or claim plus the thing already happening, with one number.** all 9 strong explainers open on action in frame 0 plus a stated question or claim (engineeredwithin1 x3 as a title card with a number, armory x3 as a spoken claim over the payoff image, decoded x3 as a spoken situation with a character in trouble).
5. **Structure that works without a voice (engineeredwithin1):** HUD plus slow-motion ladder plus numbered steps. **With a voice (decodedtheworld, armory):** problem-fix-named-part chain. We cannot do the voice route quickly; the HUD-ladder route is code-only and fits the pixel_mascot look.
6. **Two of three accounts sell a method (armory in the bio and an ad; the 72hours account in 07).** Competitor pressure is real; the cheap defence is a clearly distinct look and subject, not secrecy.
7. **Weak reels are not weak because of the art.** The two weak explainers are a no-text train reel (289K) and a mixed-style trivia reel (27.9K); the third weak reel is an ad. Sample is tiny and recent.

**What I am not sure about:** whether 4 px at 1080 survives the Instagram re-encode at the sizes viewers see (I measured the downloaded file, not the app); whether any of these were made in code or in a game engine (I guessed a real-time 3D engine plus a quantise filter from the look and from one account's own ad; unverified).
