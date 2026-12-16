UPDATE app_user SET approval_limit = CASE market
    WHEN 'SG' THEN 10000 WHEN 'HK' THEN 60000 WHEN 'AU' THEN 10000
    WHEN 'ID' THEN 100000000 WHEN 'TH' THEN 250000 WHEN 'MY' THEN 30000 END
WHERE role = 'OFFICER';

-- One Singapore claim above the limit, so a manager has something to sign off.
WITH target AS (
    SELECT c.id, c.claimed_amount, u.full_name
    FROM claim c JOIN app_user u ON u.id = c.officer_id
    WHERE c.market = 'SG' AND c.status = 'UNDER_REVIEW' AND c.claimed_amount > 12000
    ORDER BY c.reference LIMIT 1
), updated AS (
    UPDATE claim c SET status = 'AWAITING_SIGN_OFF', proposed_amount = round(t.claimed_amount * 0.9, 2),
        reserve_amount = round(t.claimed_amount * 0.9, 2), version = c.version + 1,
        decision_note = 'Damage confirmed by the surveyor. The policy excess has been deducted.'
    FROM target t WHERE c.id = t.id RETURNING c.id, c.proposed_amount, t.full_name
)
INSERT INTO claim_history (id, claim_id, action, actor_name, detail, occurred_at)
SELECT gen_random_uuid(), id, 'SIGN_OFF_REQUESTED', full_name, proposed_amount::text, now() - interval '5 hours' FROM updated;
