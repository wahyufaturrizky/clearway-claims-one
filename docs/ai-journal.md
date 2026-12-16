# AI working journal

Assistant: Claude Code. Decision is one of: accepted, challenged, overridden. "AI's choice" marks what the AI decided while building.

## 15 December 2026: planning

**Asked:** brainstorm the architecture, propose a folder structure and choose between ZardUI and Angular Material. My plan was Vercel for hosting and Neon for the database.

I gave the go-ahead on these proposals. The last column is the argument I accepted.

| AI proposal | Decision | Reasoning |
| --- | --- | --- |
| One modular Spring Boot service | accepted | Claims, history and events must be saved together. Separate services would cost time and add failure points without a scaling need. |
| REST for commands, Kafka with an outbox for follow-up work | accepted | An officer needs an immediate answer. A notification can arrive a second later and must never block a decision. |
| Angular Material over ZardUI | accepted | I suggested both. Material has the tables, stepper and date picker, and the Angular team maintains it. ZardUI copies its source into the repo, which is more code to defend. |
| PostgreSQL, hosted on Neon for the demo | accepted | The data is relational, and I have used Neon before. The same database runs locally and hosted. |
| Run locally first; Vercel hosting is optional | accepted | The brief asks for an application that starts locally, so hosting must not put that at risk. |
| Exposure per currency, with unreserved claims counted separately | accepted | Adding SGD to IDR gives a meaningless number, and hiding claims without a reserve would understate liability. |

## 15 December 2026: build

**Asked:** build the backend first, then a UI that makes a strong first impression.

| Topic | Decision | Notes |
| --- | --- | --- |
| AI proposed a feature branch | overridden | I work on `main`, as I am the only contributor. |
| AI attribution in commits | overridden | I disclose AI use here instead. |

**Asked:** use Three.js animation for each component, to draw users in.

The AI advised against a 3D canvas in every component, because it slows the app and browsers limit how many can run. It built three scenes and used CSS motion elsewhere. Testing then found a bug in its own code: the car could stall at the first stop when the first frame had no duration.

**Changed from the AI's first plan during the build:**

- Managers were limited to one market. They now see all six, because regional liability is the point of the overview.
- The TypeScript client was going to be generated from OpenAPI. The generator did not support the project's TypeScript version, so the types are written by hand.
- The officer's page was going to refresh itself like the claimant's. That would replace the claim version under a half-written decision and defeat the conflict check, so officers see a "Show latest" message instead.

**Checked by running it:** one claim from submission to settlement in the browser, a decision on outdated data, phone layout, and the Docker image without Kafka.

## 15 December 2026: hosting and final check

**Asked:** push to a private GitHub repository, deploy to Vercel with Neon, and check the work against the brief.

| Topic | Decision | Notes |
| --- | --- | --- |
| Hosting the API on Vercel without Kafka | accepted | Vercel stops idle containers, so the outbox calls the notification handler directly. Locally, Kafka is used. |
| Letting the AI send the database password to Vercel | AI declined | It wrote `scripts/push-env.mjs` instead, which I run myself. |

**Found by the final check:** the write-up said claims keep working when Kafka is down, but nobody had tried it. It was then tested by stopping Kafka, submitting claims and starting it again.

**Live site checked:** one claim from submission to settlement on Vercel and Neon, including a refused decision on outdated data. The first request took 18 seconds because the API was starting.

## 16 December 2026: remaining features and the assistant

**Asked:** build what was still listed as missing, add an AI chat button as a proof of concept, and document the repository like a senior engineer would.

| Topic | Decision | Notes |
| --- | --- | --- |
| Photos, approval limits, reassignment, company sign-in, email, safe retries | accepted | They were the top of my own "Not built" list. |
| Policy checks and payment | AI's choice | They belong to systems that do not exist here. A pretend version would prove nothing. |
| Photos in PostgreSQL instead of object storage | AI's choice | Nothing extra to run for a demo. The cost is written down. |
| Ollama for the assistant | my choice | It is free and keeps claims data on the machine. |
| About 50 evaluation questions | overridden | Too much for a proof of concept, so I had it cut to 12. |

**Found by testing the AI's own work:**

- Asking the assistant about somebody else's claim caused a server error instead of a polite refusal.
- The new email consumer read old Kafka events and would have emailed people about past claims.
- The model made up claim references, and answered "approve this claim" as if it could. Better instructions were not enough, so code now decides both.
- On new questions, an early version got 6 of 10 right after scoring 27 of 30 on the first set. The 12 that remain are a smoke test and include questions used for tuning.
- "What should I pick up next?" named the wrong claim, because the model compared dates badly. The code now works out the oldest claim, and the model only words the answer.

**Checked by running it:** company sign-in, sign-off, reassignment, photos, emails and the assistant, in the browser and at phone size.
