# Scaling decision

**Decision: stay with one service.** Add instances first, move photos out of PostgreSQL second, and split only when a signal below appears. `notification` is the first module to extract.

The figures here come from the code and simple arithmetic. Nothing has been load tested yet, and that is the first step before acting on any of them.

## Why one service

A claim, its history and its event are saved in one transaction. Splitting them would replace that guarantee with network calls and repair jobs. There is also one team and one release, so separate deployments would solve a problem nobody has.

More instances can run today. Sessions are tokens, attempt limits are counted in PostgreSQL, and only one instance at a time sends events.

## Where one service stops

Example load: 10,000 claims a day, each with six photos and about 12 events (every photo is an event too).

| Limit | Today | At the example load | First answer, without a split |
| --- | --- | --- | --- |
| **Photos in PostgreSQL** | About 300 KB each, six per claim | Up to 18 GB a day. **This is reached first.** | Object storage. Only `PhotoStore` changes. |
| **Database connections** | 5 per instance in the `prod` profile. PostgreSQL allows 100 by default. | Room for about 19 instances | A connection pooler |
| **Outbox relay** | One sender at a time, 50 events per run, then a pause of 1 second | Between one and two events a second on average. One instance can send just under 50. | A larger batch or a shorter pause |
| **Kafka consumers** | 3 partitions, so at most 3 active consumers per group | Not a limit | More partitions. This changes which partition a claim uses, so let the topic drain first. |
| **Liability report** | Added up from the claims on every request | Grows with the number of open claims | A summary table fed by the same events |

## When to split

Split a module when at least one of these is true and the answers above no longer help:

- **Its load differs:** it needs many more instances than the rest.
- **Its failures spread:** its problems slow down or stop claim decisions.
- **Its team differs:** another team owns it and waits for our releases.
- **Its data rules differ:** it needs separate storage or access for legal reasons.

## What to split, in order

1. **`notification`**: it already works from Kafka events, may be late without harm, and grows with each new channel such as SMS.
2. **`assistant`**: it only reads, and it waits seconds for a model while other requests take milliseconds.
3. **`reporting`**: only once it has its own summary table.

`claim` stays whole. It is the transaction that the design protects.

## What extracting `notification` takes

It is the easiest module to extract, but it is not free. These ties exist today:

| Tie | Change |
| --- | --- |
| `ClaimMailer` looks up the email address and role in `app_user` | Keep a small copy of contacts, fed by user events. Putting addresses in claim events would spread personal data. |
| `notification` has foreign keys to `claim` and `app_user` | Drop them and keep the IDs |
| `ClaimEvent` is a shared Java class | Publish it as a versioned schema. The topic name already ends in `v1`. |
| `/api/notifications` checks tokens with the shared secret | Sign tokens with a private key, so the new service needs only the public one |
| `direct` mode calls the module in the same process | The hosted demo would need a broker |

The move itself:

1. Deploy `services/notification` with its own database and a new consumer group, with email switched off.
2. Copy the existing notifications. The unique event ID removes any overlap.
3. Route `/api/notifications` to it, and switch email on there and off here.
4. Remove the module from this service.

Until step 4, going back means changing the route and the email switch again.
