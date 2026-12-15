# Clearway Claims

Motor and property claims for six APAC markets. Claimants report an incident, answer questions and receive a decision. Claims staff pick up, assess and settle claims, and see workload and outstanding liability.

**Live demo:** https://clearway-claims-one.vercel.app. The first visit after a quiet period takes about 20 seconds while the API starts. The demo is public, so do not enter real data. It runs without Kafka; the local setup includes it.

## Run it locally

You need Java 21, Maven, Node.js 24.15 or later, and Docker. Ports 4200, 5432, 8080 and 9092 must be free.

```bash
docker compose up -d
```

```bash
cd services/backend && ./mvnw spring-boot:run
```

```bash
cd apps/web && npm install && npm start
```

Open http://localhost:4200 and choose a demo account. The API documentation is at http://localhost:8080/swagger-ui.html.

To reset the demo data, run `docker compose down -v` and start again.

## Try this

1. As **Daniel Wong**, report an incident.
2. As **Mei Tan**, pick it up, set a reserve and ask a question.
3. As Daniel, open the notification and answer.
4. As Mei, approve the claim and record the payment.
5. As **Grace Lim**, see liability and workload across all markets.

To see both sides at once, use two browser tabs. Each tab has its own session.

## Tests

```bash
cd services/backend && ./mvnw test
```

```bash
cd apps/web && npm test
```

The backend tests start real PostgreSQL and Kafka containers, so Docker must be running.

## Hosted demo

`vercel.json` deploys the web app and the API as one Vercel project, with Neon as the database. Copy `.env.example` to `.env`, fill in the database values, then send them to Vercel and deploy:

```bash
node scripts/push-env.mjs
```

```bash
npx vercel deploy --prod
```

## Where things are

| Path | Contents |
| --- | --- |
| `services/backend` | Spring Boot API: `claim`, `identity`, `notification`, `reporting`, `shared` |
| `apps/web` | Angular app for claimants and staff |
| `docs/solution.md` | Architecture, assumptions, trade-offs and next steps |
| `docs/ai-journal.md` | AI working journal |
