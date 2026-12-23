# AI working journal

How I built this with Claude Code, as scenarios from the actual sessions. Quotes are my own prompts, shortened and with spelling corrected. The AI's side is summarised.

The AI wrote most of the code. My part was to set the direction, approve or reject proposals, question the process and ask for checks.

## At a glance

| # | Scenario | Decision |
| --- | --- | --- |
| 1 | [Structure before code](#1-structure-before-code) | Accepted |
| 2 | [ZardUI or Angular Material](#2-zardui-or-angular-material) | Accepted |
| 3 | [AI attribution in Git](#3-ai-attribution-in-git) | Overrode, with one correction from the AI |
| 4 | [Branch or main](#4-branch-or-main) | Overrode |
| 5 | [3D in every component](#5-3d-in-every-component) | AI challenged me, I accepted |
| 6 | [Hosting and the database password](#6-hosting-and-the-database-password) | Accepted a different way |
| 7 | ["Check it 100%"](#7-check-it-100) | I challenged the result |
| 8 | [Finishing the "Not built" list](#8-finishing-the-not-built-list) | Set the scope |
| 9 | [How much to test the AI assistant](#9-how-much-to-test-the-ai-assistant) | Challenged and cut |

## 15 December 2026

### 1. Structure before code

> **I asked:** "I need brainstorming and structure folder first, based on this requirement. If you have a recommendation for the folder structure, feel free to modify it."

**The AI proposed:**

| Proposal | Why I accepted it |
| --- | --- |
| One Spring Boot service, split into modules | A claim, its history and its event must be saved together. Several services would add failure points without a scaling need. |
| REST for what people wait for, Kafka for what follows | An officer needs an answer now. A notification can arrive a second later and must never block a decision. |
| PostgreSQL, hosted on Neon for the demo | The data is relational, and I have used Neon before. |
| Run locally first, hosting as a bonus | The brief asks for an application that starts locally. |
| Liability per currency, with unreserved claims counted separately | Adding SGD to IDR gives a meaningless number, and hiding claims without a reserve would understate what is owed. |

**Decision: accepted.** I said "Yes, start backend".

**Result:** [`f0e3677`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/f0e3677) holds the structure and design, before any application code.

### 2. ZardUI or Angular Material

> **I asked:** "Which do you think is better, ZardUI or Angular Material?"

**The AI proposed** Angular Material. It already has the table, pages, stepper and date picker that claims screens need. ZardUI looks more modern but copies its source into the repository.

**Decision: accepted.** I sign off every line I submit, so less copied code is better. The cost is a more generic look, which the custom theme makes up for.

### 3. AI attribution in Git

> **I asked:** "Make sure there's no trace from AI on commits, or if I'm wrong please let me know."

**The AI answered** that clean commit messages are fine, but the brief requires this journal to be committed, so the journal had to stay.

**Decision: overrode** the AI tool's default of adding itself to commits, **and accepted its correction.** AI use is disclosed here, in full, and not in each commit.

### 4. Branch or main

**The AI proposed** a separate feature branch.

> **I answered:** "Using main branch is fine, because I'm the only contributor."

**Decision: overrode.** A branch protects other people's work, and there were no other people. With a team I would use branches and reviews.

### 5. 3D in every component

> **I asked:** "You may use Three.js for animation on each component, when the user is doing interactions."

**The AI challenged this.** Every 3D canvas uses graphics power, browsers limit how many can run, and staff need tables they can read quickly. It proposed three scenes and light CSS motion elsewhere.

**Decision: accepted the smaller version.** Two of the three scenes show real state: the claim type, and how far the claim has come.

**Result:** [`36c80e1`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/36c80e1). Testing found a mistake in the AI's own code: the car could get stuck at the first stop. It was fixed before the commit.

### 6. Hosting and the database password

> **I asked:** "Deploy now", and gave the AI the Neon connection.

**The AI answered** with two limits. Vercel stops idle containers, which would also stop a Kafka consumer. And it would not send my database password to another service, even with my permission.

**Decision: accepted.** The hosted demo runs without Kafka, while the local setup uses it. The AI wrote [`push-env.mjs`](../scripts/push-env.mjs), and I ran it myself.

**What I would do differently:** put the password straight into `.env` and never into a chat.

### 7. "Check it 100%"

> **I asked:** "Can you check that? Make sure we fulfil 100% of the first requirements and don't miss anything."

**What the check found:** the write-up said that claims keep working when Kafka is down, but nobody had tried it.

**Decision: a claim in the document needs a test behind it.** Kafka was stopped, two claims were submitted, and Kafka was started again. Both claims were saved, and both notifications arrived about 9 seconds after the restart.

### Changed while building

The AI changed three of its own plans along the way:

- **Managers** were limited to one market. They now see all six, because regional liability is the point of their overview.
- **API types** were going to be generated. The generator did not support this TypeScript version, so they are written by hand.
- **The officer's page** was going to refresh itself. That could swap the claim under a half-written decision, so officers see a "Show latest" message instead.

## 16 December 2026

### 8. Finishing the "Not built" list

> **I asked:** "Photo upload, company sign-in and reassigning claims, the remaining requirements", and a chat button with RAG, an agentic workflow, an LLM gateway and evaluation. "One or two questions is enough, just to prove the concept."

**The AI proposed** to build all of it except policy checks and payment. Those belong to systems that do not exist here, and a pretend version would prove nothing.

**Decision: my scope**, with that one exception. I suggested Ollama because it is free. It also keeps claims data on the machine.

**The AI's own choice, for me to defend:** photos are stored in PostgreSQL and not in object storage. Nothing extra has to run, and the cost is written in [solution.md](solution.md#decisions).

**Mistakes found by testing its work:**

| Mistake | Fix |
| --- | --- |
| Asking about somebody else's claim caused a server error | The assistant now says that the claim is not available |
| The new email consumer replayed old Kafka events, and would have emailed people about past claims | It starts with new events only |
| "What should I pick up next?" named the wrong claim, because the model compared dates badly | Code finds the oldest claim, and the model only words the answer |

### 9. How much to test the AI assistant

The AI was running 40 to 50 test questions, which took about 4 minutes each time.

> **I asked:** "Does this part take time?" and then "Just one or two questions, please. 40 to 50 is not necessary, or is there a reason you made it like this?"

**The AI explained** that these were automatic tests and not questions in the app. They had caught the model making up claim numbers, and answering "approve this claim" as if it could. On questions it had not seen before, an early version got only 6 of 10 right.

**Decision: cut to 12.** The tests had already shown the real problems, and a proof of concept does not need more. The cost is that 12 questions are a smoke test and not proof of accuracy, and [the results](evals.md) say so.

**What I take from it:** better instructions did not stop the made-up claim numbers. Code did. So code now decides what the model may look up, and checks every figure before an answer is shown.

## What I learned about working with AI

1. **Ask it to disagree.** "If I'm wrong, let me know" saved this journal from being left out.
2. **Ask it to check its own claims.** Scenario 7 found an untested promise in a finished document.
3. **Ask why.** Scenario 9 showed what the tests were for, and that they had already done their job.
4. **Say when enough is enough.** It will keep improving things past the point that matters.

## Evidence for each entry

Added on 16 December 2026 after the first review. The entries above are unchanged.

Prompt times come from the Claude Code session log, and commit times from `git log`. All are Jakarta time (UTC+7). Entries 1 to 9 come from one session that ran over both days. Its ID starts with `9aa6161e`.

| Entry | My prompt | What else the log shows | Commits |
| --- | --- | --- | --- |
| 1 | 15 Dec, 10:00:53 | Go-ahead at 10:03:47 | [`f0e3677`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/f0e3677) |
| 2 | 15 Dec, 10:00:53 | Same prompt and go-ahead as entry 1 | [`b4a6168`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/b4a6168) |
| 3 | 15 Dec, 10:03:47 | Applied from the first commit on | [`f0e3677`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/f0e3677) |
| 4 | 15 Dec, 10:13:13 | Backend then committed straight to `main` | [`2338c4e`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/2338c4e), [`cdae4c7`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/cdae4c7), [`3bdfa6b`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/3bdfa6b), [`5b5129c`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/5b5129c), [`5526eb0`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/5526eb0) |
| 5 | 15 Dec, 10:33:05 | AI objected at 10:33:38, found the stuck car at 10:37:38 | [`36c80e1`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/36c80e1) |
| 6 | 15 Dec, 10:46:17 and 10:51:55 | AI declined to send the password at 10:45:52 and again at 10:50:19 | [`24c2a95`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/24c2a95), [`0631cf3`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/0631cf3), [`72e1c64`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/72e1c64) |
| 7 | 15 Dec, 10:51:55 | Kafka outage tested at 10:52:51 | [`f3c10e6`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/f3c10e6) |
| Changed while building | No prompt, the AI changed its own plan | Managers, API types, officer's page | [`5b5129c`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/5b5129c), [`b4a6168`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/b4a6168), [`b04455a`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/b04455a) |
| 8 | 16 Dec, 09:19:52 | Server error found by a test at 09:30:34 | [`17a9ef2`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/17a9ef2), [`93abbae`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/93abbae) |
| 9 | 16 Dec, 09:45:24 and 09:46:47 | 12-question run finished at 09:57:03 | [`17a9ef2`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/17a9ef2), [`bb0ae79`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/bb0ae79) |

**How to read the commits:** work was committed at milestones, not line by line. That is why groups of commits share one time, such as five at 10:20:02 on 15 December. They are split by topic and do not show the minutes spent on each.

The journal itself was first written as tables during the work, and rewritten as scenarios in [`3f8a7dd`](https://github.com/wahyufaturrizky/clearway-claims-one/commit/3f8a7dd). The earlier versions are in the history:

```bash
git log -p --follow -- docs/ai-journal.md
```

### After the review

A later session, which starts with `d3cac752`, began on 16 December at 16:09:18.

> **I asked:** "Got an update from the users. Based on that, please send a new full-source submission", with the review's list of improvements.

**What the AI found:** the write-up said every error uses the problem-details format. That was not true for `401` and `403`, which came back with an empty body. The generated API document also left out errors, roles and sign-in.

**What it changed:** both refusals now use the same format as the rest, with a test. The exported contract has its own test, so it cannot fall behind the code. It is the same lesson as in entry 7: a claim in the document needs a test behind it.

### After the second review

A third session, which starts with `787a748f`, began on 23 December at 10:11:42.

> **I asked:** "Got feedback from the user. Act on it like a senior principal engineer", with a list of seven points, and whether that feedback still makes sense.

**What the AI did:** it checked each point against the code before changing anything.

| Point | Result |
| --- | --- |
| Scaling decision | Added as [scaling.md](scaling.md). Writing it corrected our own claim that `notification` "only depends on events": it also reads email addresses from the user table. |
| OpenAPI as YAML | Replaced the JSON file, because two copies could disagree. The test now writes the file, and compares it with the committed one. |
| `ClaimFactory` | Not added. The tests call `new Claim(...)` once, in a helper. The reason is in [solution.md](solution.md#tests). |
| Photo raises the version | Test added. The rule was written down but had no test, the same gap as in entry 7. |
| Manager's list must not leak reserves | Test added, with a different meaning. Managers are supposed to see reserves, so it checks that claimants and officers of other markets do not. |
| Comment on the outbox lock | Added in `OutboxRelay`. |
| Assistant and other people's claims | Answered below. |

**How I know the assistant does not leak other people's claims:** its tools run as the signed-in person, and the test `assistantHelpsWithoutAModelAndRespectsAccess` has a claimant ask for somebody else's claim by reference and checks that the answer is "No claim". This is separate from the `401` fix in the second session, which only changed the format of the error.
