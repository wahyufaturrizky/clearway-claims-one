# AI working journal

Assistant: Claude Code. Decision is one of: accepted, challenged, overridden.

## 15 December 2026: planning

**Asked:** brainstorm the architecture, propose a folder structure and choose between ZardUI and Angular Material. My plan was Vercel for hosting and Neon for the database.

I gave the go-ahead on these proposals:

| AI proposal | Decision | My reasoning |
| --- | --- | --- |
| One modular Spring Boot service | accepted | _to complete_ |
| REST for commands, Kafka with an outbox for follow-up work | accepted | _to complete_ |
| Angular Material over ZardUI | accepted | _to complete_ |
| PostgreSQL, hosted on Neon for the demo | accepted | _to complete_ |
| Run locally first; Vercel hosting is optional | accepted | _to complete_ |
| Exposure per currency, with unreserved claims counted separately | accepted | _to complete_ |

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
