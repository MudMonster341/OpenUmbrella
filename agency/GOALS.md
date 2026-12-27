# Goals: the pixel-mascot reel account (set 2026-11-24, from the user's message)

The user, 2026-11-24: "set goals, and then keep looping and finishing. send me msg whenever you have any solid
doubt and want me to review ... make the system for making and then saving reels so I can post directly ... the
goal is 50k followers on insta".

## The goal

**50,000 Instagram followers** on a new account of one-off reels in the chosen look (ADR 0019: low-res 3D rendered
as pixel art, a hero object/animal with a face, no people).

Honest context: the reference accounts the user chose have 10.5K-327K followers and are weeks to months old
(research 05, 07, 08). Followers come from posting good reels often and learning from the numbers; no system can
promise the number. We measure progress by reels posted and by each reel's views, saves and follows.

## The content (the user, 2026-11-24)

- **Look:** "pixel pokemon style": cute, chunky, toy-like 3D creatures and objects with big expressive faces, cel
  shading, rendered as pixel art (ADR 0019). No people.
- **Reels:** "story reel plot stories, or the funny ones", **single self-contained parts for now**, all in **one
  shared universe** that we build and keep adding to ("think of an insane plot line"), chosen after market research.
- **Posting:** the user posts by hand at first; "then automated posting". Automation goes through an official,
  terms-compliant route (research pending) and every post stays the user's decision.
- **Queue:** whole reels and tasks can be scheduled; they queue and are picked up one by one.

## Milestones (each ends with evidence, not a claim)

| # | Milestone | Done when |
|---|---|---|
| G1 | **The look is good enough to post** | the M3 kettle look test passes the critic AND the user says yes |
| G2 | **Ready-to-post folder** | one command turns a finished reel into `agency/ready/<date>-<slug>/`: the Instagram mp4 (passes `ig_check`), a cover frame, the caption with hashtags, the first comment, and a checklist; the user posts it by hand |
| G3 | **First full reel in the new look** | a ~30 s one-off reel (hook in frame 1, a number readout, 3-4 beats, a payoff cut, a question at the end), autoreview one-off mode + critic pass, saved in `agency/ready/`, sent to the user |
| G4 | **The chain makes reels from a brief** | a brief on the dashboard runs scout -> writer (with the vendored skills) -> judge -> your approval -> animator -> sound -> autoreview -> final judge -> `agency/ready/`; one real run measured (tokens, time) |
| G5 | **A posting rhythm** | 10 reels in `agency/ready/`, topics planned two weeks ahead; the user posts them |
| U1 | **The universe** | research on viral animated series; 2-3 universe pitches (world, cast, running gags, the long plot line) for the user to pick; a universe bible in `films/` (private) |
| Q1 | **Reel queue** | reels and tasks can be queued with a time and priority and are picked up one at a time by the runner, under the usage gate |
| P1 | **Automated posting** | an official route chosen with the user (Meta's scheduler or the Graph API); never browser automation of the logged-in account |
| G6 | **Learning loop** | after 10 posted reels, the user pastes Insights; we read views/saves/follows per reel and change topics, hooks and length from the numbers |

## How the loop runs

Each loop: pick the next unfinished milestone, delegate the work (coding to Sonnet, research to Haiku), have an
independent critic judge it, fix, commit, and log it in MEMORY. Two critic rounds per gate, then the user sees it.

## When the user is asked (only solid doubts)

- A look or a reel is ready for their eyes (G1, G3, every reel before it goes to `ready/`).
- A choice that changes direction: niche or topic list, posting rhythm, a new paid or licensed tool, a download that
  needs an account.
- Anything outward-facing: nothing is posted, sent or published by the agent. The user posts.
- A licence question (rule 2) or a cost.
