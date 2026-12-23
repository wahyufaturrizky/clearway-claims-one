# API contract

[`claims-api.yml`](claims-api.yml) is the full contract: 27 operations with their roles, request and response shapes, and possible errors. Open it in [Swagger Editor](https://editor.swagger.io), or run the app and go to http://localhost:8080/swagger-ui.html.

The backend owns the contract. The test `exportedContractMatchesTheCode` generates the file from the running code as `services/backend/target/claims-api.yml`, and fails if it differs from the one here. The checks on GitHub keep the generated file as the build artifact `claims-api`.

After an API change, run the test. It fails and leaves the new file, so copy it here and commit it with the change:

```bash
cp services/backend/target/claims-api.yml docs/api/claims-api.yml
```

## Errors

Every error is an [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem, sent as `application/problem+json`. `detail` is written for the person using the app, so the screens show it as it is.

| Status | When | What the app does |
| --- | --- | --- |
| `400` | The request is invalid | Shows a message for each field |
| `401` | Not signed in, or wrong sign-in details | Goes to the sign-in page |
| `403` | The role does not allow this | Shows the message |
| `404` | No such claim, or one this user may not see. Both look the same, so nobody can find out which claims exist. | Shows the message |
| `409` | The claim changed, or its status does not allow this | Offers the latest version |
| `429` | Too many failed sign-ins or assistant questions | Shows the message |

The examples below are real responses, indented for reading.

### 409: an officer decides on an outdated screen

Mei opened the claim at version 1. It has changed since then.

```http
POST /api/claims/83c8b6a2-c2da-4d7c-82e1-0286a0e74f4a/approve
Authorization: Bearer <token>
Content-Type: application/json

{ "version": 1, "amount": 100 }
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "title": "Conflict",
  "status": 409,
  "detail": "This claim changed since you opened it. Reload it and try again.",
  "instance": "/api/claims/83c8b6a2-c2da-4d7c-82e1-0286a0e74f4a/approve"
}
```

Two officers who pick up a claim at the same moment get the same status. The one who loses sees `Someone else updated this claim. Reload it and try again.`

### 400: invalid fields

```http
POST /api/claims
Authorization: Bearer <token>
Content-Type: application/json

{
  "type": "MOTOR",
  "policyNumber": "",
  "incidentDate": "2026-12-01",
  "incidentLocation": "Orchard Road, Singapore",
  "description": "Another car hit the rear door while I was parked.",
  "claimedAmount": -5
}
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "title": "Bad Request",
  "status": 400,
  "detail": "Some fields are invalid.",
  "instance": "/api/claims",
  "errors": {
    "claimedAmount": "must be greater than 0",
    "policyNumber": "must not be blank"
  }
}
```

### 403: the wrong role

```http
HTTP/1.1 403 Forbidden
Content-Type: application/problem+json

{
  "title": "Forbidden",
  "status": 403,
  "detail": "Your role does not allow this.",
  "instance": "/api/claims/83c8b6a2-c2da-4d7c-82e1-0286a0e74f4a/approve"
}
```

To see these from your own copy, start the app and run:

```bash
node scripts/walkthrough.mjs --errors
```
