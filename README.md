<p><img src="apps/web/public/favicon.svg" alt="" height="44"></p>

# Clearway Claims

**Always know where your claim stands.**

[![Checks](https://github.com/wahyufaturrizky/clearway-claims-one/actions/workflows/checks.yml/badge.svg)](https://github.com/wahyufaturrizky/clearway-claims-one/actions/workflows/checks.yml)

Motor and property claims for six APAC markets. Claimants report an incident, add photos, answer questions and receive a decision. Claims staff pick up, assess and settle claims, managers sign off large amounts, and everyone can see workload and outstanding liability.

**Live demo:** https://clearway-claims-one.vercel.app. The first visit after a quiet period takes about 20 seconds while the API starts. The demo is public, so do not enter real data. [What differs from the local setup](#hosted-demo).

| ![Claims officer reviewing a motor claim](docs/images/claim.jpg) | ![Manager overview with liability per currency](docs/images/overview.jpg) |
| --- | --- |
| **Officer:** one claim, its progress and the next decision | **Manager:** liability per currency and team workload |
| ![Claimant reporting an incident](docs/images/report.jpg) | ![Assistant answering with its sources](docs/images/assistant.jpg) |
| **Claimant:** report an incident in three steps | **Assistant:** answers with its sources, never changes a claim |

Java 21 · Spring Boot 4 · PostgreSQL 17 · Kafka 4 · Angular 22 · Angular Material · Three.js · Ollama

## One claim, end to end

What happens between pressing **Submit** and the bell ringing:

```mermaid
sequenceDiagram
  autonumber
  actor C as Claimant
  participant W as Angular app
  participant A as Claims API
  participant D as PostgreSQL
  participant K as Kafka
  participant N as Consumers
  actor O as Officer

  C->>W: Submit claim and photos
  W->>W: Shrink photos, remove location data
  W->>A: POST /api/claims with an Idempotency-Key
  A->>D: Claim + history + event in ONE transaction
  A-->>W: 201, the claim is safe
  W->>A: POST photos, one by one
  Note over C,A: The claimant is done. What follows cannot fail the claim.
  A->>D: Outbox relay reads unpublished events
  A->>K: claims.claim-events.v1, keyed by claim
  K->>N: In-app notification and email, two separate groups
  N->>D: Save once per event ID
  W->>A: Poll for news every 8 seconds
  O->>W: Open the queue, oldest claim first
  W->>A: POST pick-up with the version on screen
  alt Nobody was faster
    A-->>W: 200, assigned
  else A colleague took it, or the claim changed
    A-->>W: 409, show the latest version
  end
```

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Angular app<br/>claimant and staff routes"]
  end
  subgraph API["Spring Boot, one deployable"]
    identity["identity<br/>sign-in, roles, limits"]
    claim["claim<br/>lifecycle, photos"]
    reporting["reporting<br/>workload, liability"]
    assistant["assistant<br/>search, tools, model gateway"]
    relay["outbox relay"]
    notification["notification<br/>in-app, email"]
  end
  UI -->|"REST + JWT"| identity & claim & reporting & assistant
  assistant -->|"reads as the signed-in user"| claim & reporting
  claim -->|"one transaction"| DB[("PostgreSQL")]
  reporting --> DB
  DB --> relay --> K{{"Kafka"}} --> notification --> DB
  notification --> Mail["Mail server"]
  identity -.->|"OpenID Connect + PKCE"| IdP["Company sign-in"]
  assistant -.->|"OpenAI-compatible API"| LLM["Ollama or hosted model"]
```

Dotted lines are optional. Without them the app still works. The reasons behind this shape, and what each choice costs, are in [docs/solution.md](docs/solution.md).

## What happens when things go wrong

| Situation | Result | Where |
| --- | --- | --- |
| Two officers pick up the same claim | One gets it, the other sees a clear message | `Claim`, `ClaimService` |
| An officer decides on an outdated screen | Refused with `409`, and the page offers the latest version | `ClaimService.requireVersion` |
| The connection drops during submission | Pressing submit again returns the same claim | `Idempotency-Key` |
| Kafka is down | Claims keep working. Events wait in the outbox and go out when it returns | `OutboxRelay` |
| An event arrives twice | One notification, one email | Unique event ID |
| The mail server is down | Only emails wait | Separate consumer group |
| An approval is above the officer's limit | It goes to a manager. The claimant sees nothing until it is signed off | `Claim.approve` |
| Somebody guesses a claim's address | `404`, the same as a claim that does not exist | `ClaimService.findVisible` |
| Somebody guesses passwords | Blocked after five failures, per account and address | `RateLimiter` |
| The AI model is down, or makes up a figure | The answer comes from the guides or claims data instead | `Assistant` |

## The assistant

**Ask Clearway** answers questions such as "What should I pick up next?" or "What photos should I take?". It is a proof of concept for one idea: **code decides what the model may see and whether its answer is good enough. The model only chooses and words it.**

```mermaid
flowchart TB
  Q["Question"] --> ACT{"Asks to change<br/>something?"}
  ACT -->|yes| REF["Fixed answer:<br/>I can only look things up"]
  ACT -->|no| RAG["Search the guides<br/>words + meaning,<br/>filtered by role"]
  RAG --> GW["Model gateway<br/>local model first, hosted next"]
  GW <-->|"at most 4 calls"| T["Read-only tools<br/>run as the signed-in user"]
  GW --> CHK{"Every figure found<br/>in the evidence?"}
  CHK -->|yes| OUT["Answer with sources"]
  CHK -->|"no, retry once"| GW
  CHK -->|"still no"| FB["Show the data or<br/>guide section itself"]
  GW -->|"no model reachable"| FB
```

| Part | What it does here | Code |
| --- | --- | --- |
| **RAG pipeline** | Splits the guides into sections and ranks them by words (BM25) and by meaning (embeddings). Staff sections are removed before ranking, so a claimant's question can never reach them. | [`GuideSearch`](services/backend/src/main/java/com/clearway/claims/assistant/GuideSearch.java) |
| **Agentic workflow** | A short loop in which the model picks from read-only tools. There is no tool that changes a claim. | [`Assistant`](services/backend/src/main/java/com/clearway/claims/assistant/Assistant.java), [`AssistantTools`](services/backend/src/main/java/com/clearway/claims/assistant/AssistantTools.java) |
| **LLM gateway** | One place for models, timeouts and failover. A failing model rests for a minute while the next takes over. Calls, tokens and time are recorded, the question is not. | [`ModelGateway`](services/backend/src/main/java/com/clearway/claims/assistant/ModelGateway.java) |
| **LLM evaluation** | 12 questions, including attempts to see other people's claims, checked automatically. | [Latest results](docs/evals.md), [questions](services/backend/src/test/resources/evals/cases.json) |

The evaluation is a smoke test, not an accuracy claim. It earned its place: it caught the model inventing claim references and answering an approval request as if it could approve. Both are now prevented by code and not by a prompt.

## Run it locally

You need Java 21, Node.js 24.15 or later, and Docker. Ports 4200, 5432, 8080, 9092, 1025 and 8025 must be free.

```bash
docker compose up -d
```

```bash
cd services/backend && ./mvnw spring-boot:run
```

```bash
cd apps/web && npm install && npm start
```

| Open | For |
| --- | --- |
| http://localhost:4200 | The app. Choose a demo account to sign in. |
| http://localhost:8025 | Every email the app sent |
| http://localhost:8080/swagger-ui.html | API documentation |

To reset the demo data, run `docker compose down -v` and start again.

<details>
<summary><strong>Optional: the AI model</strong></summary>

Without a model, the assistant quotes the guides and reads claims data directly. For written answers, install [Ollama](https://ollama.com) and run:

```bash
ollama pull qwen2.5:7b
```

```bash
ollama pull nomic-embed-text
```

Any hosted model with an OpenAI-compatible API works too. Set `ASSISTANT_URL`, `ASSISTANT_API_KEY` and `ASSISTANT_MODEL`. Claims data that a question needs is then sent to that provider.
</details>

<details>
<summary><strong>Optional: company sign-in</strong></summary>

This starts Keycloak as a stand-in for the company's identity provider:

```bash
docker compose --profile sso up -d
```

```bash
cd services/backend && SPRING_PROFILES_ACTIVE=sso ./mvnw spring-boot:run
```

The sign-in page then shows **Sign in with Clearway staff account**. Use `mei.tan` or `grace.lim` with the demo password. `outsider` has a company account but no access to claims, so the app refuses it.
</details>

## Try this

[`docs/walkthrough.md`](docs/walkthrough.md) gives the expected result of each step. With the app running, `node scripts/walkthrough.mjs` checks them all.

1. As **Daniel Wong**, report an incident and add a photo.
2. As **Mei Tan**, pick it up, set a reserve and ask a question.
3. As Daniel, open the notification and answer.
4. As Mei, approve more than SGD 10,000. It goes to a manager.
5. As **Grace Lim**, sign it off, then see liability across all markets.
6. Ask the assistant to approve a claim. It will not.

To see both sides at once, use two browser tabs. Each tab has its own session.

## Tests

```bash
cd services/backend && ./mvnw test
```

```bash
cd apps/web && npm test
```

The backend tests start real PostgreSQL and Kafka containers, so Docker must be running. Both suites run on every push. The assistant evaluation needs a model and runs on request:

```bash
cd services/backend && ./mvnw test -Dtest=AssistantEvals -Dskipped.groups=none
```

## Hosted demo

`vercel.json` deploys the web app and the API as one Vercel project, with Neon as the database. Vercel stops idle containers, so the hosted demo runs without Kafka, email and company sign-in. The outbox passes events straight to the notifications. The assistant works without a model unless one is configured.

Copy `.env.example` to `.env`, fill it in, send the settings to Vercel and deploy:

```bash
node scripts/push-env.mjs
```

```bash
npx vercel deploy --prod
```

## Where things are

| Path | Contents |
| --- | --- |
| [`services/backend`](services/backend/src/main/java/com/clearway/claims) | Spring Boot API: `claim`, `identity`, `notification`, `reporting`, `assistant`, `shared` |
| [`apps/web`](apps/web/src/app) | Angular app for claimants and staff |
| [`docs/solution.md`](docs/solution.md) | Assumptions, decisions with their costs, and next steps |
| [`docs/scaling.md`](docs/scaling.md) | Limits of the single service, and when to split it |
| [`docs/walkthrough.md`](docs/walkthrough.md) | The "Try this" steps with expected results, by hand or by script |
| [`docs/api`](docs/api/README.md) | The API contract as an OpenAPI file, with error examples |
| [`services/backend/src/test`](services/backend/src/test/java/com/clearway/claims) | Lifecycle, concurrent pick-up, duplicate events, access and liability tests |
| [`db/migration`](services/backend/src/main/resources/db/migration) | Flyway migrations |
| [`docs/ai-journal.md`](docs/ai-journal.md) | How AI was used, and what was challenged |
| [`docs/evals.md`](docs/evals.md) | Latest assistant evaluation |

## Author

**Wahyu Fatur Rizky** · [LinkedIn](https://linkedin.com/in/wahyu-fatur-rizky/) · [GitHub](https://github.com/wahyufaturrizky)
