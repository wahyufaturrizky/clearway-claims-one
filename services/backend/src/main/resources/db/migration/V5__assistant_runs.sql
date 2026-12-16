-- One row per question to the assistant: how it was answered and what it cost. The question itself is not stored.
CREATE TABLE assistant_run (
    id            uuid PRIMARY KEY,
    user_id       uuid        NOT NULL REFERENCES app_user,
    outcome       varchar(20) NOT NULL,
    provider      varchar(40),
    model         varchar(80),
    tools         varchar(200) NOT NULL DEFAULT '',
    model_calls   integer     NOT NULL,
    input_tokens  integer     NOT NULL,
    output_tokens integer     NOT NULL,
    duration_ms   bigint      NOT NULL,
    asked_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_run_asked_at_idx ON assistant_run (asked_at);
