# Solution design

The backend and both user journeys are built and run locally. See [Not built](#not-built) for what is missing.

## Questions in the brief, answered

| Question | Answer |
| --- | --- |
| Core entities | A claim, its claimant and officer, information requests, history and notifications. See [Entities](#entities). |
| One service or more | One, split into modules. What drives it is that a claim, its history and its event must be saved together. See [when that would change](scaling.md). |
| Synchronous or event-driven | Anything a person waits for is a REST call. What follows from it, such as notifications, is an event. |
| Two user types, one Angular app | One login and shell, then separate lazy-loaded routes for claimants and staff. Both use the same claim page, which shows each role its own actions. |
| The contract, and who defines it | REST, defined by the backend and published as OpenAPI. Errors use the standard problem-details format. See [the contract and error examples](api/README.md). |
| Asynchronous processing on both tiers | The backend saves events in an outbox and sends them through Kafka. The frontend checks for changes every 8 to 15 seconds and warns an officer whose claim has changed. |
| What an officer needs to see | Unassigned claims with the oldest first, their own claims, age, and what is waiting for a claimant. |
| What the system knows about liability | Reserves, approved but unpaid amounts, and how many open claims have no reserve. See [Exposure](#exposure). |

## Scope, in build order

1. Claim lifecycle API with rules, persistence and tests
2. Login, roles and ownership checks
3. Outbox, Kafka and the notification consumer
4. Workload and exposure queries
5. Angular: officer queue and claim detail, then claimant submit and track
6. Manager dashboard
7. Photos, approval limits with manager sign-off, reassignment, company sign-in, email and safe retries
8. The assistant

All eight are done. The backend came first because the rest depends on it.

## Architecture

The [README](../README.md#architecture) has the diagram, and follows [one claim from end to end](../README.md#one-claim-end-to-end).

## Claim lifecycle

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED
  SUBMITTED --> UNDER_REVIEW: officer picks up
  UNDER_REVIEW --> INFO_REQUESTED: officer asks
  INFO_REQUESTED --> UNDER_REVIEW: claimant replies
  UNDER_REVIEW --> APPROVED: within the officer's limit
  UNDER_REVIEW --> AWAITING_SIGN_OFF: above the limit
  AWAITING_SIGN_OFF --> APPROVED: manager signs off
  AWAITING_SIGN_OFF --> UNDER_REVIEW: manager sends back
  UNDER_REVIEW --> REJECTED: reason required
  APPROVED --> SETTLED: payment recorded
  REJECTED --> [*]
  SETTLED --> [*]
```

A manager can assign or reassign a claim at any step before it is closed. A claimant sees `AWAITING_SIGN_OFF` as "In review", because a proposed amount is not a promise.

## Entities

- **User**: role (`CLAIMANT`, `OFFICER`, `MANAGER`), market and approval limit
- **Claim**: reference, type (`MOTOR`, `PROPERTY`), market, currency, claimant, assigned officer, status, incident details, claimed amount, reserve, approved amount, version
- **Photo**: up to six per claim, until a decision is made
- **InformationRequest**: question, answer and their timestamps; belongs to a claim
- **ClaimHistory**: who changed what and when; written in the same transaction as the change
- **OutboxEvent**: event waiting to be published
- **Notification**: message for a user; stores the source event ID so a redelivered event is ignored

### Markets, currencies and the manager's view

There is no separate market or currency table. Six fixed markets are an enum, [`Market`](../services/backend/src/main/java/com/clearway/claims/shared/Market.java), and each one carries its currency and time zone.

| Market | Currency | Time zone | Officer's approval limit (example) |
| --- | --- | --- | --- |
| `SG` Singapore | SGD | Asia/Singapore | 10,000 |
| `HK` Hong Kong | HKD | Asia/Hong_Kong | 60,000 |
| `AU` Australia | AUD | Australia/Sydney | 10,000 |
| `ID` Indonesia | IDR | Asia/Jakarta | 100,000,000 |
| `TH` Thailand | THB | Asia/Bangkok | 250,000 |
| `MY` Malaysia | MYR | Asia/Kuala_Lumpur | 30,000 |

How that reaches the entities:

| Entity | Field | Rule |
| --- | --- | --- |
| **User** | `market` | Required for claimants and officers. Empty for managers, which is what gives them every market. A database check enforces the first part. |
| **User** | `approval_limit` | Has no currency of its own. It is in the currency of the officer's market, the only market they can act in. |
| **Claim** | `market`, `currency` | Copied from the claimant's market at submission and never changed. The claimed, reserve, proposed and approved amounts are all in this currency. |

One rule decides who sees what: if the user has a market, it is used and any market they ask for is ignored. If not, the user is a manager, and the market they ask for is an optional filter. The claims list and all three reports follow it.

So the manager's cross-market view is a query and not an entity. `GET /api/reports/exposure` groups open claims by market and currency and returns one row for each, so a manager gets six rows and an officer gets one. There is deliberately no regional total, because adding SGD to IDR means nothing without a rate. If the business wants one, I would add a table of dated exchange rates owned by Finance, convert when reading, and label the result as an estimate with its rate date. Claims would not change.

`managerSeesEveryMarketInItsOwnCurrency` in [`ClaimsApiTests`](../services/backend/src/test/java/com/clearway/claims/ClaimsApiTests.java) covers this.

## Decisions

| Decision | Why | Cost |
| --- | --- | --- |
| One backend service, split into modules | One team and one transactional core. Separate services would add network failures and deployment work without a scaling need. | Modules scale together. [The scaling decision](scaling.md) covers the limits, when to split, and why `notification` goes first. |
| REST for commands and queries | The user needs an immediate answer: accepted, invalid, or already taken. | The caller waits for the database write. |
| Kafka for what happens after a change | A notification failure must not fail a claim decision, and new consumers can be added without changing `claim`. | Notifications arrive slightly later. |
| Transactional outbox | Saving a claim and publishing to Kafka cannot be one transaction. The outbox prevents lost events. | Events can be delivered twice, so consumers must be idempotent. |
| PostgreSQL | Relational data with strong consistency. The same engine runs locally and on Neon. | SQL Server tooling is on the required software list, but the brief leaves the database open. |
| Optimistic locking on claims | If two officers pick up the same claim, one succeeds and the other gets `409`. | The UI must handle the conflict. |
| Exposure read directly from claims | It is always current and simple at this volume. | At scale, move to a projection fed by Kafka. |
| The backend owns the API contract | The OpenAPI document is generated from the code, so it cannot drift from it. | The TypeScript types in `core/models.ts` are written by hand. Generating them is a next step. |
| Polling, not WebSockets | Claims change over hours or days, so a delay of 8 to 15 seconds is fine, and the server stays stateless. | Some requests return nothing new. |
| Officers send the claim version with every action | Locking alone only catches simultaneous saves. This also refuses a decision based on an outdated screen. | The officer has to reload after a conflict. |
| Three.js in three places only | Login, the claim type picker and the claim's progress. The last two show real state. It loads separately (about 113 KB compressed) and stops drawing when nothing moves or it is off screen, except for the login and picker scenes, which keep moving while visible. With reduced motion it draws one still frame. | More code to maintain, so each scene is decoration and the page works without it. |
| Token in session storage | It is simple and ends with the tab. | A script injection could read it. Production should use HTTP-only cookies. |
| Company sign-in ends in the app's own token | Both ways of signing in lead to one kind of session, so the rest of the API does not care which was used. Roles stay in this app. | Removing somebody at the provider takes effect when their session ends, after at most 8 hours. |
| Photos in PostgreSQL | A photo and its history are saved together, and nothing extra has to run. The browser shrinks each photo to about 300 KB. | The database grows. With real volume, photos belong in object storage, and only `PhotoStore` would change. |
| A photo raises the claim's version | An officer cannot decide without seeing new evidence. | A photo added mid-decision makes the officer look again. |
| Email as its own Kafka consumer group | A mail server that is down delays only emails. | If the app stops between sending an email and saving that fact, the email is sent twice. |
| Limits counted in PostgreSQL, not Redis | They hold across instances without another service. | One more write for each failed sign-in. |
| A small gateway instead of an AI framework | About 170 lines cover what is needed and are easy to explain. | No streaming, and only OpenAI-compatible APIs. |
| Guide search in memory, not in a vector database | Fewer than 30 sections take no noticeable time to compare. | Thousands of sections would need pgvector. |
| One Angular app with lazy `claimant` and `staff` routes | Shared login and API client, separate screens. Guards only improve navigation; the API enforces access. | Both audiences share a release. |
| Angular Material | Maintained by the Angular team, with table, sorting, pagination, stepper and date picker. | Default styling looks generic. |

## Exposure

Outstanding exposure is the approved amount for `APPROVED` claims, plus the reserve for every other open claim.

- Totals are **per currency** and never added across currencies.
- Open claims without a reserve are **counted separately**, so the total does not silently understate liability.

## Assumptions

- The brief does not name the six markets. Assumed: Singapore, Hong Kong, Australia, Indonesia, Thailand, Malaysia.
- A claim belongs to one market and uses that market's currency.
- Officers pick up claims themselves, within their own market. Only the assigned officer can act on a claim.
- Managers see every market. They assign claims and sign off large amounts, but do not assess claims.
- The approval limits are examples: SGD 10,000 in Singapore, and similar values elsewhere.
- The approved amount cannot exceed the claimed amount.
- A claim open for 7 days or more is highlighted.
- The reserve is internal, so the API never sends it to claimants.
- The incident date is checked in the market's time zone.
- Users are seeded. Company sign-in matches a verified email to a staff user and never creates one.
- The policy number is recorded but not checked.

## Assistant safety

- **Access:** tools run as the signed-in person, through the same service as the screens. Staff guides are filtered out before the search.
- **No actions:** every tool only reads. Requests to act get a fixed answer before a model is involved.
- **Instructions hidden in a claim:** a claimant writes the description that an officer's assistant reads. It is marked as data, and the worst outcome is a bad sentence, because the model can change nothing.
- **Made-up figures:** every number in an answer must appear in what the model was given. This does not catch a wrong word or a real number in the wrong place, so the sources are shown.
- **Privacy:** with Ollama, nothing leaves the machine. With a hosted model, the claims data a question needs is sent to that provider. Real customer data would need a suitable contract first.
- **Cost:** 30 questions in 10 minutes for each person, and at most 4 model calls for each question.

## Kafka and failures

- If Kafka is down, claims still work. Events wait in the outbox and are sent in order when it returns.
- If an event arrives twice, the unique event ID stops a second notification.
- If an event cannot be processed, it is retried three times and then moved to a dead-letter topic.

## Tests

The tests cover the places where a mistake would be costly:

- the main lifecycle rules
- the full flow through PostgreSQL and Kafka, including duplicate delivery
- two officers picking up one claim at the same moment
- decisions on outdated data
- access by owner, market, role and assignment
- exposure at each step from submission to settlement
- approval limits, sign-off and reassignment
- photos, checked by content and visible only to people who can see the claim
- one claim from several copies of the same submission
- the exported API contract, which must match the code
- reserves, which staff see in every market they cover and claimants never see
- a new photo, which makes an officer's open screen outdated
- the assistant: access by role, made-up figures and model failover
- which actions staff are offered on screen

There is no `ClaimFactory` or test builder. `new Claim(...)` appears twice in the code: once in `ClaimService.submit`, and once in a helper method in `ClaimTest` that every unit test uses. The API tests create claims through the API. A factory would add a class without removing any repetition. A second test class that needs claims would be the reason to move the helper into a shared builder.

## Hosting

Local is the primary target. `vercel.json` describes a demo on Vercel with Neon as the database. Vercel's services and Container Runtime were both in beta when checked on 15 December 2026.

Vercel stops a container after 5 minutes without traffic, which would also stop a Kafka consumer. For that reason the hosted demo sets `MESSAGING_MODE=direct`: the outbox passes events straight to the notification handler. A production deployment would use an always-on host and Kafka.

The demo accounts are part of this setup. Remove `classpath:db/demo` from `spring.flyway.locations` before using real data.

## Time and shortcuts

Going by the first prompt and the last commit of each day, the work took about two hours: one on 15 December for the platform, and 45 minutes on 16 December for photos, sign-off, company sign-in and the assistant.

After the first review, a later session on 16 December added the exported API contract, the scripted walkthrough, the market and currency notes, and the references in the journal.

After the second review, a session on 23 December added the scaling decision, moved the contract to YAML, and added tests for photos and reserves.

The shortcuts this led to:

- **Few frontend tests.** They cover which actions staff are offered. The rest was checked by hand in the browser.
- **API types written by hand**, so a change in the API can break the app without a warning while building.
- **Demo users and one shared password** are part of the database setup.
- **A small local AI model**, chosen because it is free. A stronger one would word answers better.

With a second chance, I would generate the API types from the first day, and decide how far to test the assistant before building it.

## Not built

In the order I would add them:

1. Policy checks and payment, through the systems that own them
2. Photos in object storage, with a virus scan
3. SMS, as another consumer of the same Kafka topic
4. HTTP-only cookies for the session
5. TypeScript types generated from OpenAPI
6. Tracing across the API and Kafka. Metrics are ready for Prometheus, including events waiting in the outbox.
7. More evaluation questions, written by claims staff
