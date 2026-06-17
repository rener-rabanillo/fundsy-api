USE `db_fundsy`;

CREATE VIEW users AS
SELECT
BIN_TO_UUID(`public_id`) AS public_id,
`name`,
`email`,
`password`,
`profile_picture_url`,
`created_at`,
`modified_at`
FROM `user`;

CREATE VIEW accounts AS
(
    SELECT
    BIN_TO_UUID(a.`public_id`) AS account_public_id,
    a.`type` AS account_type,
    a.`name` AS account_name,
    a.`icon` AS account_icon,
    a.`is_off_budget` AS is_off_budget,
    CAST(c.`current_balance` AS DOUBLE) AS cash_current_balance,
    CAST(e.`current_balance` AS DOUBLE) AS ewallet_current_balance,
    CAST(e.`wallet_limit` AS DOUBLE) AS ewallet_limit,
    CAST(db.`current_balance` AS DOUBLE) AS debit_current_balance,
    CAST(db.`interest_rate` AS DOUBLE) AS debit_interest_rate,
    db.`interest_interval` AS debit_interest_interval,
    CAST(cr.`outstanding_balance` AS DOUBLE) AS credit_outstanding_balance,
    CAST(cr.`statement_balance` AS DOUBLE) AS credit_statement_balance,
    CAST(cr.`credit_limit` AS DOUBLE) AS credit_limit,
    cr.`statement_day` AS credit_statement_day,
    cr.`payment_day` AS credit_payment_day,
    BIN_TO_UUID(u.`public_id`) AS user_public_id,
    a.`created_at` AS created_at,
    a.`modified_at` AS modified_at,
    a.`deleted_at` AS deleted_at
    FROM `account` AS a
    LEFT JOIN `cash` AS c ON a.`id` = c.`id`
    LEFT JOIN `ewallet` AS e ON a.`id` = e.`id`
    LEFT JOIN `debit` AS db ON a.`id` = db.`id`
    LEFT JOIN `credit` AS cr ON a.`id` = cr.`id`
    INNER JOIN `user` AS u ON a.`user_id` = u.`id`
)
UNION
(
    SELECT
    BIN_TO_UUID(a.`public_id`) AS account_public_id,
    a.`type` AS account_type,
    a.`name` AS account_name,
    a.`icon` AS account_icon,
    a.`is_off_budget` AS is_off_budget,
    CAST(c.`current_balance` AS DOUBLE) AS cash_current_balance,
    CAST(e.`current_balance` AS DOUBLE) AS ewallet_current_balance,
    CAST(e.`wallet_limit` AS DOUBLE) AS ewallet_limit,
    CAST(db.`current_balance` AS DOUBLE) AS debit_current_balance,
    CAST(db.`interest_rate` AS DOUBLE) AS debit_interest_rate,
    db.`interest_interval` AS debit_interest_interval,
    CAST(cr.`outstanding_balance` AS DOUBLE) AS credit_outstanding_balance,
    CAST(cr.`statement_balance` AS DOUBLE) AS credit_statement_balance,
    CAST(cr.`credit_limit` AS DOUBLE) AS credit_limit,
    cr.`statement_day` AS credit_statement_day,
    cr.`payment_day` AS credit_payment_day,
    BIN_TO_UUID(u.`public_id`) AS user_public_id,
    a.`created_at` AS created_at,
    a.`modified_at` AS modified_at,
    a.`deleted_at` AS deleted_at
    FROM `account` AS a
    RIGHT JOIN `cash` AS c ON a.`id` = c.`id`
    RIGHT JOIN `ewallet` AS e ON a.`id` = e.`id`
    RIGHT JOIN `debit` AS db ON a.`id` = db.`id`
    RIGHT JOIN `credit` AS cr ON a.`id` = cr.`id`
    INNER JOIN `user` AS u ON a.`user_id` = u.`id`
);

CREATE VIEW categories AS
(
	SELECT
	BIN_TO_UUID(c.`public_id`) AS category_public_id,
	c.`type` AS category_type,
	c.`name` AS category_name,
	c.`icon` AS category_icon,
	i.`is_recurring` AS is_recurring_income,
	i.`payor` AS income_payor,
	CAST(i.`amount_to_receive` AS DOUBLE) AS amount_to_receive,
	BIN_TO_UUID(ia.`public_id`) AS income_destination_account_public_id,
	ia.`type` AS income_destination_account_type,
	ia.`name` AS income_destination_account_name,
	ia.`icon` AS income_destination_account_icon,
	i.`start_date` AS income_start_date,
	i.`end_date` AS income_end_date,
	i.`interval` AS income_interval,
	CAST(e.`budget_amount` AS DOUBLE) AS budget_amount,
	BIN_TO_UUID(ea.`public_id`) AS budget_source_account_public_id,
	ea.`type` AS budget_source_account_type,
	ea.`name` AS budget_source_account_name,
	ea.`icon` AS budget_source_account_icon,
	e.`is_rolled_over` AS is_rolled_over,
	CAST(e.`rollover_amount` AS DOUBLE) AS rollover_amount,
	e.`is_recurring` AS is_recurring_expense,
	e.`payee` AS expense_payee,
	CAST(e.`amount_to_pay` AS DOUBLE) AS amount_to_pay,
	e.`start_date` AS expense_start_date,
	e.`end_date` AS expense_end_date,
	e.`interval` AS expense_interval,
	CAST(g.`target_amount` AS DOUBLE) AS goal_target_amount,
	g.`target_date` AS goal_target_date,
	CAST(ln.`loaned_amount` AS DOUBLE) AS loaned_amount,
	BIN_TO_UUID(lna.`public_id`) AS loan_destination_account_public_id,
	lna.`type` AS loan_destination_account_type,
	lna.`name` AS loan_destination_account_name,
	lna.`icon` AS loan_destination_account_icon,
	ln.`due_date` AS loan_due_date,
	CAST(ld.`lent_amount` AS DOUBLE) AS lent_amount,
	BIN_TO_UUID(lda.`public_id`) AS lending_source_account_public_id,
	lda.`type` AS lending_source_account_type,
	lda.`name` AS lending_source_account_name,
	lda.`icon` AS lending_source_account_icon,
	ld.`due_date` AS lending_due_date,
	BIN_TO_UUID(u.`public_id`) AS user_public_id,
	c.`created_at` AS created_at,
	c.`modified_at` AS modified_at,
	c.`deleted_at` AS deleted_at
	FROM `category` AS c
	LEFT JOIN `income` AS i ON c.`id` = i.`id`
	LEFT JOIN `expense` AS e ON c.`id` = e.`id`
	LEFT JOIN `goal` AS g ON c.`id` = g.`id`
	LEFT JOIN `loan` AS ln ON c.`id` = ln.`id`
	LEFT JOIN `lending` AS ld ON c.`id` = ld.`id`
	LEFT JOIN `account` AS ia ON i.`destination_id` = ia.`id`
	LEFT JOIN `account` AS ea ON e.`budget_source_id` = ea.`id`
	LEFT JOIN `account` AS lna ON ln.`destination_id` = lna.`id`
	LEFT JOIN `account` AS lda ON ld.`source_id` = lda.`id`
	INNER JOIN `user` AS u ON c.`user_id` = u.`id`
)
UNION
(
	SELECT
	BIN_TO_UUID(c.`public_id`) AS category_public_id,
	c.`type` AS category_type,
	c.`name` AS category_name,
	c.`icon` AS category_icon,
	i.`is_recurring` AS is_recurring_income,
	i.`payor` AS income_payor,
	CAST(i.`amount_to_receive` AS DOUBLE) AS amount_to_receive,
	BIN_TO_UUID(ia.`public_id`) AS income_destination_account_public_id,
	ia.`type` AS income_destination_account_type,
	ia.`name` AS income_destination_account_name,
	ia.`icon` AS income_destination_account_icon,
	i.`start_date` AS income_start_date,
	i.`end_date` AS income_end_date,
	i.`interval` AS income_interval,
	CAST(e.`budget_amount` AS DOUBLE) AS budget_amount,
	BIN_TO_UUID(ea.`public_id`) AS budget_source_account_public_id,
	ea.`type` AS budget_source_account_type,
	ea.`name` AS budget_source_account_name,
	ea.`icon` AS budget_source_account_icon,
	e.`is_rolled_over` AS is_rolled_over,
	CAST(e.`rollover_amount` AS DOUBLE) AS rollover_amount,
	e.`is_recurring` AS is_recurring_expense,
	e.`payee` AS expense_payee,
	CAST(e.`amount_to_pay` AS DOUBLE) AS amount_to_pay,
	e.`start_date` AS expense_start_date,
	e.`end_date` AS expense_end_date,
	e.`interval` AS expense_interval,
	CAST(g.`target_amount` AS DOUBLE) AS goal_target_amount,
	g.`target_date` AS goal_target_date,
	CAST(ln.`loaned_amount` AS DOUBLE) AS loaned_amount,
	BIN_TO_UUID(lna.`public_id`) AS loan_destination_account_public_id,
	lna.`type` AS loan_destination_account_type,
	lna.`name` AS loan_destination_account_name,
	lna.`icon` AS loan_destination_account_icon,
	ln.`due_date` AS loan_due_date,
	CAST(ld.`lent_amount` AS DOUBLE) AS lent_amount,
	BIN_TO_UUID(lda.`public_id`) AS lending_source_account_public_id,
	lda.`type` AS lending_source_account_type,
	lda.`name` AS lending_source_account_name,
	lda.`icon` AS lending_source_account_icon,
	ld.`due_date` AS lending_due_date,
	BIN_TO_UUID(u.`public_id`) AS user_public_id,
	c.`created_at` AS created_at,
	c.`modified_at` AS modified_at,
	c.`deleted_at` AS deleted_at
	FROM `category` AS c
	RIGHT JOIN `income` AS i ON c.`id` = i.`id`
	RIGHT JOIN `expense` AS e ON c.`id` = e.`id`
	RIGHT JOIN `goal` AS g ON c.`id` = g.`id`
	RIGHT JOIN `loan` AS ln ON c.`id` = ln.`id`
	RIGHT JOIN `lending` AS ld ON c.`id` = ld.`id`
	LEFT JOIN `account` AS ia ON i.`destination_id` = ia.`id`
	LEFT JOIN `account` AS ea ON e.`budget_source_id` = ea.`id`
	LEFT JOIN `account` AS lna ON ln.`destination_id` = lna.`id`
	LEFT JOIN `account` AS lda ON ld.`source_id` = lda.`id`
	INNER JOIN `user` AS u ON c.`user_id` = u.`id`
);

CREATE VIEW transactions AS
(
    SELECT
    BIN_TO_UUID(t.`public_id`) AS transaction_public_id,
    t.`type` AS transaction_type,
    t.`date` AS transaction_date,
    CAST(t.`amount` AS DOUBLE) AS transaction_amount,
    BIN_TO_UUID(c.`public_id`) AS category_public_id,
    c.`type` AS category_type,
    c.`name` AS category_name,
    c.`icon` AS category_icon,
    t.`notes` AS transaction_notes,
    i.`payor` AS inflow_payor,
    BIN_TO_UUID(ida.`public_id`) AS inflow_destination_account_public_id,
    ida.`type` AS inflow_destination_account_type,
    ida.`name` AS inflow_destination_account_name,
    ida.`icon` AS inflow_destination_account_icon,
    o.`payee` AS outflow_payee,
    BIN_TO_UUID(osa.`public_id`) AS outflow_source_account_public_id,
    osa.`type` AS outflow_source_account_type,
    osa.`name` AS outflow_source_account_name,
    osa.`icon` AS outflow_source_account_icon,
    BIN_TO_UUID(trs.`public_id`) AS transfer_source_account_public_id,
    trs.`type` AS transfer_source_account_type,
    trs.`name` AS transfer_source_account_name,
    trs.`icon` AS transfer_source_account_icon,
    BIN_TO_UUID(trd.`public_id`) AS transfer_destination_account_public_id,
    trd.`type` AS transfer_destination_account_type,
    trd.`name` AS transfer_destination_account_name,
    trd.`icon` AS transfer_destination_account_icon,
    BIN_TO_UUID(u.`public_id`) AS user_public_id,
    t.`created_at` AS created_at,
    t.`modified_at` AS modified_at,
    t.`deleted_at` AS deleted_at
    FROM `transaction` AS t
    LEFT JOIN `inflow` AS i ON t.`id` = i.`id`
    LEFT JOIN `outflow` AS o ON t.`id` = o.`id`
    LEFT JOIN `transfer` AS tr ON t.`id` = tr.`id`
    LEFT JOIN `category` AS c ON t.`category_id` = c.`id`
    LEFT JOIN `account` AS ida ON i.`destination_id` = ida.`id`
    LEFT JOIN `account` AS osa ON o.`source_id` = osa.`id`
    LEFT JOIN `account` AS trs ON tr.`source_id` = trs.`id`
    LEFT JOIN `account` AS trd ON tr.`destination_id` = trd.`id`
    INNER JOIN `user` AS u ON t.`user_id` = u.`id`
)
UNION
(
    SELECT
    BIN_TO_UUID(t.`public_id`) AS transaction_public_id,
    t.`type` AS transaction_type,
    t.`date` AS transaction_date,
    CAST(t.`amount` AS DOUBLE) AS transaction_amount,
    BIN_TO_UUID(c.`public_id`) AS category_public_id,
    c.`type` AS category_type,
    c.`name` AS category_name,
    c.`icon` AS category_icon,
    t.`notes` AS transaction_notes,
    i.`payor` AS inflow_payor,
    BIN_TO_UUID(ida.`public_id`) AS inflow_destination_account_public_id,
    ida.`type` AS inflow_destination_account_type,
    ida.`name` AS inflow_destination_account_name,
    ida.`icon` AS inflow_destination_account_icon,
    o.`payee` AS outflow_payee,
    BIN_TO_UUID(osa.`public_id`) AS outflow_source_account_public_id,
    osa.`type` AS outflow_source_account_type,
    osa.`name` AS outflow_source_account_name,
    osa.`icon` AS outflow_source_account_icon,
    BIN_TO_UUID(trs.`public_id`) AS transfer_source_account_public_id,
    trs.`type` AS transfer_source_account_type,
    trs.`name` AS transfer_source_account_name,
    trs.`icon` AS transfer_source_account_icon,
    BIN_TO_UUID(trd.`public_id`) AS transfer_destination_account_public_id,
    trd.`type` AS transfer_destination_account_type,
    trd.`name` AS transfer_destination_account_name,
    trd.`icon` AS transfer_destination_account_icon,
    BIN_TO_UUID(u.`public_id`) AS user_public_id,
    t.`created_at` AS created_at,
    t.`modified_at` AS modified_at,
    t.`deleted_at` AS deleted_at
    FROM `transaction` AS t
    RIGHT JOIN `inflow` AS i ON t.`id` = i.`id`
    RIGHT JOIN `outflow` AS o ON t.`id` = o.`id`
    RIGHT JOIN `transfer` AS tr ON t.`id` = tr.`id`
    LEFT JOIN `category` AS c ON t.`category_id` = c.`id`
    LEFT JOIN `account` AS ida ON i.`destination_id` = ida.`id`
    LEFT JOIN `account` AS osa ON o.`source_id` = osa.`id`
    LEFT JOIN `account` AS trs ON tr.`source_id` = trs.`id`
    LEFT JOIN `account` AS trd ON tr.`destination_id` = trd.`id`
    INNER JOIN `user` AS u ON t.`user_id` = u.`id`
);