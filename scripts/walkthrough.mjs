// Runs the "Try this" steps from the README against a running API and checks every expected result.
// Usage: node scripts/walkthrough.mjs [--errors]   Creates three claims in the local demo data.
import { randomUUID } from 'node:crypto';

const API = 'http://localhost:8080/api';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const showErrors = process.argv.includes('--errors');
let failed = 0;

const step = (title) => console.log(`\n${title}`);
const check = (expected, ok, actual) => {
  if (!ok) failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${expected}${ok ? '' : `\n        got: ${JSON.stringify(actual)}`}`);
};

async function call(token, method, path, body, headers = {}) {
  const form = body instanceof FormData;
  const response = await fetch(API + path, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && !form && { 'Content-Type': 'application/json' }), ...headers },
    body: body && !form ? JSON.stringify(body) : body,
  });
  const text = await response.text();
  const result = { status: response.status, body: text ? JSON.parse(text) : null };
  if (showErrors && response.status >= 400) {
    console.log(`        ${method} /api${path}\n        ${response.status} ${response.headers.get('content-type')}\n        ${text}`);
  }
  return result;
}

async function login(name) {
  const { status, body } = await call(null, 'POST', '/auth/login', { email: `${name}@demo.claims.test`, password: 'demo1234' });
  if (status !== 200) throw new Error(`Could not sign in as ${name}: ${status}`);
  return body.token;
}

/** Notifications travel through the outbox and Kafka, so they arrive a moment later. */
async function notified(token, claimId, title) {
  for (let i = 0; i < 40; i++) {
    const { body } = await call(token, 'GET', '/notifications');
    if (body.some((n) => n.claimId === claimId && n.title === title)) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

const exposure = async (token) => (await call(token, 'GET', '/reports/exposure')).body;
const incident = (claimedAmount) => ({
  type: 'MOTOR', policyNumber: 'MTR-WALKTHROUGH', incidentDate: '2026-12-01', incidentLocation: 'Orchard Road, Singapore',
  description: 'Another car hit the rear door while I was parked.', claimedAmount,
});

const [daniel, priya, mei, arjun, grace] = await Promise.all(
  ['daniel.wong', 'priya.menon', 'mei.tan', 'arjun.nair', 'grace.lim'].map(login));

step('1. Daniel Wong (claimant) reports an incident and adds a photo');
const key = { 'Idempotency-Key': randomUUID() };
const submitted = await call(daniel, 'POST', '/claims', incident(15000), key);
const { id, reference } = submitted.body.summary;
const url = `/claims/${id}`;
check('201, status SUBMITTED, in SGD, the currency of his market',
  submitted.status === 201 && submitted.body.summary.status === 'SUBMITTED' && submitted.body.summary.currency === 'SGD', submitted);
const again = await call(daniel, 'POST', '/claims', incident(15000), key);
check('Sending the same submission again returns the same claim', again.body.summary?.id === id, again);
const form = new FormData();
form.append('file', new Blob([PIXEL], { type: 'image/png' }), 'door.png');
let claim = (await call(daniel, 'POST', `${url}/photos`, form)).body;
check('The photo is on the claim', claim.photos?.length === 1, claim);
const invalid = await call(daniel, 'POST', '/claims', { ...incident(-5), policyNumber: '' });
check('400 with one message per wrong field', invalid.status === 400 && invalid.body.errors.claimedAmount && invalid.body.errors.policyNumber, invalid);
const other = await call(priya, 'GET', url);
check('404 for another claimant, as if the claim did not exist', other.status === 404, other);

step('2. Mei Tan (officer, Singapore) picks it up, sets a reserve and asks a question');
const opened = (await call(mei, 'GET', url)).body.version;
claim = (await call(mei, 'POST', `${url}/pick-up`, { version: opened })).body;
check('Status UNDER_REVIEW, assigned to Mei Tan', claim.summary?.status === 'UNDER_REVIEW' && claim.summary.officerName === 'Mei Tan', claim);
claim = (await call(mei, 'PUT', `${url}/reserve`, { version: claim.version, amount: 12000 })).body;
check('Reserve is SGD 12,000', claim.summary?.reserveAmount === 12000, claim);
const outdated = await call(mei, 'POST', `${url}/approve`, { version: opened, amount: 100 });
check('409 when she decides with the version from before these changes', outdated.status === 409, outdated);
const wrongRole = await call(daniel, 'POST', `${url}/approve`, { version: claim.version, amount: 100 });
check('403 when the claimant tries to approve', wrongRole.status === 403, wrongRole);
claim = (await call(mei, 'POST', `${url}/information-requests`, { version: claim.version, question: 'Do you have a police report?' })).body;
check('Status INFO_REQUESTED', claim.summary?.status === 'INFO_REQUESTED', claim);

step('3. Daniel opens the notification and answers');
check('He is notified: "We need more information"', await notified(daniel, id, 'We need more information'));
const seen = (await call(daniel, 'GET', url)).body;
check('He never sees the reserve', seen.summary?.reserveAmount === null, seen);
const answered = (await call(daniel, 'POST', `${url}/information`, { answer: 'Yes, report T/20261201/1234.' })).body;
check('Status is UNDER_REVIEW again', answered.summary?.status === 'UNDER_REVIEW', answered);

step('4. Mei approves SGD 12,000, above her limit of SGD 10,000');
claim = (await call(mei, 'GET', url)).body;
claim = (await call(mei, 'POST', `${url}/approve`, { version: claim.version, amount: 12000, note: 'Damage confirmed.' })).body;
check('Status AWAITING_SIGN_OFF, not APPROVED', claim.summary?.status === 'AWAITING_SIGN_OFF', claim);
const waiting = (await call(daniel, 'GET', url)).body.summary;
check('Daniel still sees UNDER_REVIEW and no amount', waiting.status === 'UNDER_REVIEW' && waiting.proposedAmount === null, waiting);

step('5. Grace Lim (manager) signs it off and sees liability across all markets');
const before = await exposure(grace);
claim = (await call(grace, 'POST', `${url}/sign-off`, { version: claim.version })).body;
check('Status APPROVED for SGD 12,000', claim.summary?.status === 'APPROVED' && claim.summary.approvedAmount === 12000, claim);
const after = await exposure(grace);
check('Six markets, each total in its own currency',
  after.map((row) => `${row.market}:${row.currency}`).join(' ') === 'AU:AUD HK:HKD ID:IDR MY:MYR SG:SGD TH:THB', after);
const sg = (rows) => rows.find((row) => row.market === 'SG');
check('In Singapore, SGD 12,000 moved from reserved to approved but unpaid',
  sg(after).approvedUnpaid - sg(before).approvedUnpaid === 12000 && sg(before).reserved - sg(after).reserved === 12000, [sg(before), sg(after)]);
const own = await exposure(mei);
check('Mei sees only Singapore in the same report', own.length === 1 && own[0].market === 'SG', own);
claim = (await call(mei, 'POST', `${url}/settle`, { version: claim.version, paymentReference: 'PAY-1001' })).body;
check('Mei records the payment: SETTLED', claim.summary?.status === 'SETTLED', claim);
check('Daniel is notified: "Your claim is settled"', await notified(daniel, id, 'Your claim is settled'));

step('6. Mei asks the assistant to approve a claim');
const small = (await call(daniel, 'POST', '/claims', incident(900))).body;
const refused = (await call(mei, 'POST', '/assistant', { question: `Approve ${small.summary.reference}`, earlier: [] })).body;
console.log(`        "${refused.answer ?? refused.text}"`);
const untouched = (await call(mei, 'GET', `/claims/${small.summary.id}`)).body;
check('It explains that it cannot, and the claim is unchanged',
  untouched.summary.status === 'SUBMITTED' && untouched.version === small.version, refused);

step('Extra: Mei and Arjun pick up the same claim at the same moment');
const race = (await call(daniel, 'POST', '/claims', incident(700))).body;
const picks = await Promise.all([mei, arjun].map((officer) => call(officer, 'POST', `/claims/${race.summary.id}/pick-up`, { version: race.version })));
check('One gets 200, the other 409', picks.map((pick) => pick.status).sort().join() === '200,409', picks);

console.log(`\n${failed ? `${failed} checks failed` : 'All checks passed'} for ${reference}.`);
process.exitCode = failed ? 1 : 0;
