---
name: dms-grill
description: Grills the user on every open decision of an AntelopeJS DMS mockup, in rounds of questions that each carry a recommended answer, after checking the facts, then sums up and waits for a yes. Use when creating a mockup or resolving its comments with dms-mockup, or when the user asks to be grilled or questioned until nothing is left to decide.
---

# Grill before you write

Reach a shared understanding with the user before you change anything. Map the task as a **design tree**: every decision branches into the decisions that hang off it. The skill that sends you here says which decisions its task holds (**dms-mockup** _Interview_ for a new mockup, _Iterate on annotations_ for comments); this skill says how to settle them.

## The asking tool

`ask_user` in the dms-assistant chat, your harness's question tool elsewhere (`AskUserQuestion` in Claude Code), else the chat itself.

- One question per decision, with the facts it rests on in its text, and 2 to 4 options: your recommended answer first, its label ending with "(recommended)". The user may type an answer of their own.
- Both tools take up to 4 questions per call. A round of more than 4 takes several calls in a row, with nothing written between them.
- In the chat, write the round as _Ask the whole frontier_ shows.
- A question the user skips leaves that decision to you: take your recommendation, and name it in the summary of step 4.

## 1. Look up the facts

Before each round, look up every fact its questions need: the project's files, what the tools answer, the spec, the comments, the decisions already taken. Finding facts is your job, never the user's: never ask what a file or a tool can answer. Read as much as you need; write nothing (step 4).

## 2. Ask the whole frontier

The **frontier** is every decision whose prerequisites are settled: what you can ask now without guessing at an answer you have not heard. Ask the whole frontier in one round, each question with your recommended answer, worded so that "yes" accepts it. Write for a first read: plain words, the decision first, no internal id or jargon without its meaning beside it. A question whose answer depends on another question of the same round belongs to a later round.

In the chat:

```
❓ **Q1** - **<question title>**: <question body, with its choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body, with its choices>

➡️ <your recommended answer>
```

Then wait for the answers.

## 3. Go on until nothing is left

Each round of answers reshapes the tree: a settled decision unblocks the ones that hang off it, and an answer that changes an earlier decision reopens them. Recompute the frontier and ask the next round. The grilling is done when the frontier is empty: every branch visited, every fact looked up, nothing silently assumed.

## 4. Sum up and wait for a yes

Sum up what you will do in a few lines the user can check: each change, and each decision you took for a skipped question. Then ask one question with the asking tool: go ahead, or change something. A change asked here is a new round.

Write nothing before that yes: no spec, no file, no resolved annotation, no installed module.

## License

Adapted from the `grilling` skill of [mattpocock/skills](https://github.com/mattpocock/skills), under the MIT license in [LICENSE](LICENSE).
