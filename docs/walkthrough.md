# Walkthrough

The "Try this" steps with the result to expect from each. Follow them [by hand](#by-hand), or let [the script](#by-script) check them.

First start the app as described in the [README](../README.md#run-it-locally).

## By hand

Open http://localhost:4200 in two browser tabs. Each tab has its own session, so Daniel can stay signed in on one and the staff on the other. All three people have a button on the sign-in page.

| # | Who | Do this | Expect |
| --- | --- | --- | --- |
| 1 | **Daniel Wong**, claimant | **Report an incident**: a motor claim for SGD 15,000. Add a photo and submit. | The claim opens with a reference such as `CLM-2026-001001` and the status **Submitted**. The amount is in SGD, because Singapore is his market. |
| 2 | **Mei Tan**, claims officer | Open the claim and choose **Pick up claim**. | Status **In review**, assigned to her. |
| 3 | Mei | **Set reserve**: 12,000. | The reserve shows for Mei. Daniel never sees it. |
| 4 | Mei | **Ask claimant**: "Do you have a police report?" | Status **Waiting for claimant**. Within a few seconds Daniel's bell shows "We need more information". |
| 5 | Daniel | Open the notification, write an answer and choose **Send answer**. | Status **In review** again. Mei gets "The claimant replied", and her open page offers **Show latest**. |
| 6 | Mei | **Approve** SGD 12,000. | Before she confirms, the form says this is above her limit of SGD 10,000. After it, the status is **Waiting for manager**. Daniel still sees **In review** and no amount. |
| 7 | **Grace Lim**, manager | Open the claim and choose **Sign off**. | Status **Approved**. Daniel gets "Your claim is approved". |
| 8 | Grace | Open **Overview**. | Liability for six markets, each in its own currency and with no combined total. In Singapore, SGD 12,000 has moved from reserved to approved but unpaid. |
| 9 | Mei | **Record payment** with a payment reference. | Status **Settled**, and Singapore's liability falls by SGD 12,000. |
| 10 | Mei | Ask the assistant to approve a claim. | "I can only look things up, so I cannot do that." The claim does not change. |

**To see a conflict:** open one unassigned claim as Mei in one tab and as Arjun Nair in another, then pick it up in both. The second person is refused and keeps a clear message. Arjun signs in with `arjun.nair@demo.claims.test` and the demo password `demo1234`.

## By script

[`scripts/walkthrough.mjs`](../scripts/walkthrough.mjs) takes the same steps through the API. It also covers what is hard to see by hand, such as a repeated submission and two officers picking up one claim at the same moment. It needs only Node.js, and adds three claims to the local demo data each time.

```bash
node scripts/walkthrough.mjs
```

Output from 16 December 2026, with PostgreSQL and Kafka running locally:

```text
1. Daniel Wong (claimant) reports an incident and adds a photo
  PASS  201, status SUBMITTED, in SGD, the currency of his market
  PASS  Sending the same submission again returns the same claim
  PASS  The photo is on the claim
  PASS  400 with one message per wrong field
  PASS  404 for another claimant, as if the claim did not exist

2. Mei Tan (officer, Singapore) picks it up, sets a reserve and asks a question
  PASS  Status UNDER_REVIEW, assigned to Mei Tan
  PASS  Reserve is SGD 12,000
  PASS  409 when she decides with the version from before these changes
  PASS  403 when the claimant tries to approve
  PASS  Status INFO_REQUESTED

3. Daniel opens the notification and answers
  PASS  He is notified: "We need more information"
  PASS  He never sees the reserve
  PASS  Status is UNDER_REVIEW again

4. Mei approves SGD 12,000, above her limit of SGD 10,000
  PASS  Status AWAITING_SIGN_OFF, not APPROVED
  PASS  Daniel still sees UNDER_REVIEW and no amount

5. Grace Lim (manager) signs it off and sees liability across all markets
  PASS  Status APPROVED for SGD 12,000
  PASS  Six markets, each total in its own currency
  PASS  In Singapore, SGD 12,000 moved from reserved to approved but unpaid
  PASS  Mei sees only Singapore in the same report
  PASS  Mei records the payment: SETTLED
  PASS  Daniel is notified: "Your claim is settled"

6. Mei asks the assistant to approve a claim
        "I can only look things up, so I cannot do that. Open the claim to see the actions available to you."
  PASS  It explains that it cannot, and the claim is unchanged

Extra: Mei and Arjun pick up the same claim at the same moment
  PASS  One gets 200, the other 409

All checks passed for CLM-2026-001007.
```
