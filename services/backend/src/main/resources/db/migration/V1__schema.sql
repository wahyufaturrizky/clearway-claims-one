CREATE TABLE app_user (
    id            uuid PRIMARY KEY,
    email         varchar(255) NOT NULL UNIQUE,
    password_hash varchar(100) NOT NULL,
    full_name     varchar(120) NOT NULL,
    role          varchar(20)  NOT NULL CHECK (role IN ('CLAIMANT', 'OFFICER', 'MANAGER')),
    market        varchar(2),
    -- Managers work across the region. Everyone else belongs to one market.
    CHECK (role = 'MANAGER' OR market IS NOT NULL)
);

CREATE SEQUENCE claim_reference_seq START 1001;

CREATE TABLE claim (
    id                uuid PRIMARY KEY,
    reference         varchar(20)   NOT NULL UNIQUE,
    type              varchar(20)   NOT NULL CHECK (type IN ('MOTOR', 'PROPERTY')),
    status            varchar(20)   NOT NULL,
    market            varchar(2)    NOT NULL,
    currency          varchar(3)    NOT NULL,
    claimant_id       uuid          NOT NULL REFERENCES app_user,
    officer_id        uuid          REFERENCES app_user,
    policy_number     varchar(40)   NOT NULL,
    incident_date     date          NOT NULL,
    incident_location varchar(200)  NOT NULL,
    description       varchar(4000) NOT NULL,
    claimed_amount    numeric(19,2) NOT NULL CHECK (claimed_amount > 0),
    reserve_amount    numeric(19,2) CHECK (reserve_amount >= 0),
    approved_amount   numeric(19,2) CHECK (approved_amount > 0),
    decision_note     varchar(2000),
    payment_reference varchar(80),
    submitted_at      timestamptz   NOT NULL,
    decided_at        timestamptz,
    settled_at        timestamptz,
    version           bigint        NOT NULL,
    CHECK (status = 'SUBMITTED' OR officer_id IS NOT NULL),
    CHECK (status NOT IN ('APPROVED', 'SETTLED') OR approved_amount IS NOT NULL)
);
CREATE INDEX claim_queue_idx ON claim (market, status, submitted_at);
CREATE INDEX claim_claimant_idx ON claim (claimant_id, submitted_at DESC);
CREATE INDEX claim_officer_idx ON claim (officer_id, status);

CREATE TABLE information_request (
    id           uuid PRIMARY KEY,
    claim_id     uuid          NOT NULL REFERENCES claim,
    question     varchar(2000) NOT NULL,
    answer       varchar(4000),
    requested_at timestamptz   NOT NULL,
    answered_at  timestamptz
);
CREATE INDEX information_request_claim_idx ON information_request (claim_id);

CREATE TABLE claim_history (
    id          uuid PRIMARY KEY,
    claim_id    uuid         NOT NULL REFERENCES claim,
    action      varchar(30)  NOT NULL,
    actor_name  varchar(120) NOT NULL,
    detail      varchar(4000),
    occurred_at timestamptz  NOT NULL
);
CREATE INDEX claim_history_claim_idx ON claim_history (claim_id, occurred_at);

CREATE TABLE outbox_event (
    sequence     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id     uuid        NOT NULL UNIQUE,
    event_key    varchar(64) NOT NULL,
    payload      text        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
);
CREATE INDEX outbox_unpublished_idx ON outbox_event (sequence) WHERE published_at IS NULL;

CREATE TABLE notification (
    id         uuid PRIMARY KEY,
    event_id   uuid         NOT NULL UNIQUE,
    user_id    uuid         NOT NULL REFERENCES app_user,
    claim_id   uuid         NOT NULL REFERENCES claim,
    title      varchar(200) NOT NULL,
    message    varchar(500) NOT NULL,
    created_at timestamptz  NOT NULL,
    read_at    timestamptz
);
CREATE INDEX notification_user_idx ON notification (user_id, created_at DESC);
