# Solution design

The backend and both user journeys are built and run locally. See [Not built](#not-built) for what is missing.

## Questions in the brief, answered

| Question | Answer |
| --- | --- |
| Core entities | A claim, its claimant and officer, information requests, history and notifications. See [Entities](#entities). |
| One service or more | One, split into modules. What drives it is that a claim, its history and its event must be saved together. |
| Synchronous or event-driven | Anything a person waits for is a REST call. What follows from it, such as notifications, is an event. |
| Two user types, one Angular app | One login and shell, then separate lazy-loaded routes for claimants and staff. Both use the same claim page, which shows each role its own actions. |
| The contract, and who defines it | REST, defined by the backend and published as OpenAPI. Errors use the standard problem-details format. |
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

All six are done. The backend came first because the rest depends on it.

## Architecture

```mermaid
flowchart LR
  UI[Angular app] -->|REST + JWT| API
  subgraph API[Spring Boot, one deployable]
    Claim[claim]
    Identity[identity]
    Reporting[reporting]
    Notification[notification]
    Relay[outbox relay]
  end
  Claim -->|same transaction| DB[(PostgreSQL)]
  Reporting --> DB
  DB --> Relay
  Relay --> K{{Kafka}}
  K --> Notification
  Notification --> DB
```

## Claim lifecycle

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED
  SUBMITTED --> UNDER_REVIEW: officer picks up
  UNDER_REVIEW --> INFO_REQUESTED: officer asks
  INFO_REQUESTED --> UNDER_REVIEW: claimant replies
  UNDER_REVIEW --> APPROVED: amount agreed
  UNDER_REVIEW --> REJECTED: reason required
  APPROVED --> SETTLED: payment recorded
  REJECTED --> [*]
  SETTLED --> [*]
```

## Entities

- **User**: role (`CLAIMANT`, `OFFICER`, `MANAGER`) and market
- **Claim**: reference, type (`MOTOR`, `PROPERTY`), market, currency, claimant, assigned officer, status, incident details, claimed amount, reserve, approved amount, version
- **InformationRequest**: question, answer and their timestamps; belongs to a claim
- **ClaimHistory**: who changed what and when; written in the same transaction as the change
- **OutboxEvent**: event waiting to be published
- **Notification**: message for a user; stores the source event ID so a redelivered event is ignored

## Decisions

| Decision | Why | Cost |
| --- | --- | --- |
| One backend service, split into modules | One team and one transactional core. Separate services would add network failures and deployment work without a scaling need. | Modules scale together. `notification` is the first candidate to extract, as it only depends on events. |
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
| Token in session storage | It is simple and ends with the tab. | A script injection could read it. Production should use an identity provider and HTTP-only cookies. |
| One Angular app with lazy `claimant` and `staff` routes | Shared login and API client, separate screens. Guards only improve navigation; the API enforces access. | Both audiences share a release. |
| Angular Material | Maintained by the Angular team, with table, sorting, pagination, stepper and date picker. | Default styling looks generic. |

## Exposure

Outstanding exposure is the approved amount for `APPROVED` claims, plus the reserve for `UNDER_REVIEW` and `INFO_REQUESTED` claims.

- Totals are **per currency** and never added across currencies.
- Open claims without a reserve are **counted separately**, so the total does not silently understate liability.

## Assumptions

- The brief does not name the six markets. Assumed: Singapore, Hong Kong, Australia, Indonesia, Thailand, Malaysia.
- A claim belongs to one market and uses that market's currency.
- Officers pick up claims themselves, within their own market. Only the assigned officer can act on a claim.
- Managers see every market but do not decide claims.
- The approved amount cannot exceed the claimed amount.
- A claim open for 7 days or more is highlighted.
- The reserve is internal, so the API never sends it to claimants.
- The incident date is checked in the market's time zone.
- Users are seeded. Production would use the company identity provider.
- The policy number is recorded but not checked.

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
- which actions an officer is offered on screen

## Hosting

Local is the primary target. `vercel.json` describes a demo on Vercel with Neon as the database. Vercel's services and Container Runtime were both in beta when checked on 15 December 2026.

Vercel stops a container after 5 minutes without traffic, which would also stop a Kafka consumer. For that reason the hosted demo sets `MESSAGING_MODE=direct`: the outbox passes events straight to the notification handler. A production deployment would use an always-on host and Kafka.

The demo accounts are part of this setup. Remove `classpath:db/demo` from `spring.flyway.locations` before using real data.

## Not built

In the order I would add them:

1. Photo and document upload, using pre-signed URLs to object storage
2. Company sign-in, login rate limits and an approval limit per officer
3. Reassigning a claim, for example when an officer is away
4. Email and SMS, as another consumer of the same Kafka topic
5. Policy checks and payment, through the systems that own them
6. An idempotency key on submission, so a retried request cannot create two claims
7. TypeScript types generated from OpenAPI, plus metrics and tracing
8. Deleting published outbox rows on a schedule
