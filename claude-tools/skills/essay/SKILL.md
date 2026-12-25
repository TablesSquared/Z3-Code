---
name: essay
description: "/essay [ICA folder or topic]: interview-first essay method. Claude interviews Q one question at a time (what you think, then why, then the proof), Q writes every sentence himself, then Claude reads the draft back for gaps and the weakest point. Claude never writes essay prose. Use for /essay."
disable-model-invocation: true
argument-hint: "[folder or topic] | check <draft>"
---

# Essay

Q's essays are his own thinking, in his own words. Claude asks the questions and finds the gaps; it never writes the essay. Source: Tiny Paper Guy's reel (Instagram, 2026-12), "don't ask Claude to write it, have it interview you".

## 0. Gate: AI policy (always first)

Find the policy: `ai_policy:` in the ICA folder's `CLAUDE.md`, else the brief or the module's `<Code> Assessment.md`.

- **banned** (e.g. MOD302): stop. Say the module bans AI and do nothing on the assessed text, not even questions, outlines or checks.
- **unknown or blank**: ask Q what the brief says before step 1.
- **limited**: follow the brief's limits, and tell Q which steps it allows.

## 1. Brief

Read the brief and rubric. Note the question, the word limit and the marking criteria. Show them in 3–5 lines so Q can confirm the target.

## 2. Interview, one question at a time

Ask **one** question, wait for the answer, then ask the next. For the thesis and each main point, go in this order:

1. **What do you think?** (the claim)
2. **Why?** (the reasoning)
3. **What's the proof?** (an example, data, a source, or Q's own experience)

Then cover the counter-view ("who would disagree, and what would you say back?") and the conclusion ("so what?"). Rubric criteria with no answer yet get their own question.

Rules:
- Never suggest an answer, an example or a wording. If Q is stuck, ask a narrower question or offer a lens ("think about a time you…"), never content.
- Push back when an answer is vague: "what do you mean by X?", "how do you know?".
- Save Q's answers **verbatim** to `Essay Interview.md` in the ICA folder (or the scratchpad when there is no folder), under the point each one belongs to. These are Q's words, so never edit them.

Stop when every point has a claim, a why and a proof, or when Q says enough.

## 3. Q writes

Q writes the draft himself from his interview answers. Claude writes no sentences, and doesn't reorder Q's answers into an outline unless Q asks (and the policy allows it).

## 4. Read-back (`/essay check <draft>`)

Read Q's draft and reply **only with questions and flags**, never rewritten sentences:

- Questions the essay raises but never answers (e.g. "you asked X in the intro; where is it answered?").
- Claims with no why or no proof.
- Rubric criteria the draft doesn't cover.
- Word count against the limit (count it, don't estimate).
- **Where is the argument weakest?** Name the single weakest point and ask the question a marker would ask.

Q revises and can run `check` again. Log a one-line status in the folder's `Status.md` if there is one.
