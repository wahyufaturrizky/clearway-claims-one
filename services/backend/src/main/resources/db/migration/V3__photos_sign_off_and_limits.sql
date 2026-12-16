-- An officer may approve up to this amount alone. Zero means every approval needs a manager.
ALTER TABLE app_user ADD COLUMN approval_limit numeric(19,2) NOT NULL DEFAULT 0 CHECK (approval_limit >= 0);

ALTER TABLE claim
    ADD COLUMN proposed_amount numeric(19,2) CHECK (proposed_amount > 0),
    ADD COLUMN photo_count integer NOT NULL DEFAULT 0 CHECK (photo_count BETWEEN 0 AND 6),
    ADD COLUMN submission_key uuid,
    ADD CHECK (status <> 'AWAITING_SIGN_OFF' OR proposed_amount IS NOT NULL);
-- A retried submission carries the same key and must not create a second claim.
CREATE UNIQUE INDEX claim_submission_key_idx ON claim (claimant_id, submission_key);

CREATE TABLE claim_photo (
    id           uuid PRIMARY KEY,
    claim_id     uuid         NOT NULL REFERENCES claim,
    file_name    varchar(120) NOT NULL,
    content_type varchar(20)  NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
    content      bytea        NOT NULL,
    uploaded_at  timestamptz  NOT NULL
);
CREATE INDEX claim_photo_claim_idx ON claim_photo (claim_id, uploaded_at);

-- Shared by all instances, so a limit holds however many are running.
CREATE TABLE rate_event (
    bucket      varchar(320) NOT NULL,
    occurred_at timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX rate_event_idx ON rate_event (bucket, occurred_at);

-- Lets each Kafka consumer recognise an event it has already handled.
CREATE TABLE processed_event (
    consumer     varchar(40) NOT NULL,
    event_id     uuid        NOT NULL,
    processed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (consumer, event_id)
);
