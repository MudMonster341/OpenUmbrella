# 0018 — The agency's reel chain: look, voice, models and reference reels

**Date:** 2026-11-21
**Status:** **Accepted** (the user's answers to four questions, 2026-11-21).
**Relates to:** ADR 0017 (the agency), `agency/NEXT_SESSION_PROMPT.md`, CLAUDE.md rules 1, 2 and 3.

## Context

One brief on the dashboard is to start a chain: Scout, Reel analyst, Writer, scriptcheck and Script judge, voice,
Animator, autoreview and Final judge, then a review inbox. Four choices blocked the build.

## Decisions

1. **The one-off look is picked by looking.** We render 2-3 short candidate frames with tools already in the stack
   (one is three.js `RenderPixelatedPass`, MIT) and the user chooses. No look is assumed before then.
2. **Voice: Piper for test reels, VoiceStudio for the final once a reel is approved.** The user's words: "maybe piper
   for test reels, once approved then final is the voice studio".
   - **Licence flag (rule 2):** VoiceStudio's default model (OmniVoice) is **CC-BY-NC**. A final voiced with it
     **cannot be used commercially**. Before the first final, the user must confirm that reel is non-commercial, or
     a commercially licensed VoiceStudio voice must be chosen. The chain must not pick the default silently.
   - VoiceStudio runs ~15x slower than real time and returns no word timings (`tools/reelkit/align.py` supplies
     them). An 80 s final takes ~20 minutes to voice.
   - Piper is archived upstream; it works today, and nothing will fix it if it breaks.
3. **Models: Haiku for Scout and analyst, Sonnet for Writer and Animator, Opus for both judges with a Sonnet floor.**
   One reel is roughly 6-8 runs and 3-8 usage units, about 10-15% of the learned ~46-unit 5-hour window, and about
   twice that if a judge sends work back twice. **This is an estimate, not a measurement**; stage (e) measures it.
4. **Reference reels: both.** The Scout always does web research. When the user pastes links, `tools/reelkit`
   downloads them with yt-dlp and the analyst reads them.
   - Downloading from Instagram is against Instagram's terms of service; the user chose it knowing that.
   - yt-dlp marks `instagram:user` (profiles) BROKEN. Single reel links may still work, and a failed download must
     be reported, not skipped.
   - Downloads go to `research/` (gitignored, never shipped), as for every reference reel.

## Consequences

- The Animator stage (d) waits for the look choice.
- The voice stage needs a mode switch (test/final) and a licence check before a final.
- The orchestrator counts units per stage, so the estimate in (3) can be replaced with a number.
