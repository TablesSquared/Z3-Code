---
name: pitch
description: "/pitch [project or draft]: shape anything that has to sell (pitch deck, project video, Lean Canvas, cover letter, portfolio, poster) by audience awareness: match the hook to awareness, the mechanism to sophistication, the promise to desire. Diagnoses first, then builds on Q's own draft or bullets. Use for /pitch."
disable-model-invocation: true
argument-hint: "[folder | draft | topic]"
---

# Pitch

Framework: `Wiki/concepts/Market Awareness Levels.md` (from Hugo Fetiza's reel; Schwartz's awareness stages). Read it first.

## 0. Gate

Check the folder's `ai_policy` (ICA `CLAUDE.md`, else the brief or `<Code> Assessment.md`). If it is banned, stop. If it is unknown, ask Q. Q's text comes first: when Q has a draft or bullets, refine those; draft from scratch only when Q has none and agrees.

## 1. Diagnose (ask only what the brief doesn't answer, ≤4 questions)

| Question | Decides |
|---|---|
| Who is the audience (lecturer, investor panel, employer, end user)? | everything below |
| **Awareness:** do they know the problem? that solutions exist? you? | the hook |
| **Sophistication:** have they already heard the same claim from rivals or other teams? | promise or mechanism |
| **Desire:** what do they already want (marks, ROI, a reliable hire, saved time)? | the promise |

## 2. Build the spine

1. **Hook**, matched to awareness:

   | Awareness | Hook |
   |---|---|
   | Unaware | Story, secret or identity shift |
   | Problem aware | Their pain, stated better than they would |
   | Solution aware | The big promise |
   | Product aware | Proof |
   | Most aware | The offer or ask |

2. **Promise:** the result, tied to the desire from step 1.
3. **Mechanism:** if the market is sophisticated, explain *how* it works differently and give it a name.
4. **Price the free option** (`Wiki/concepts/Cost of the Free Alternative.md`): name what the buyer uses now, then ask questions that let them compute its yearly hidden cost (people × time × rate, fines, risk). Put your price beside that figure, never against $0.
5. **Proof:** demos, data, tests, testimonials, past results (Q's real ones only; never invent figures).
6. **Ask:** what the audience should do next.

Show the spine as a table (each element, Q's material, any gap). Then help fill the gaps in Q's voice. For slides, use one spine element per slide group.

## 3. Check

- Does the hook match the diagnosed awareness level?
- Is every claim backed by proof, or marked as a gap?
- Is there a unique mechanism if rivals make the same promise?
- Does it meet the rubric criteria and the length or slide limit (count, don't estimate)?
