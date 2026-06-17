USE `db_fundsy`;
DELIMITER //

-- +--------------------------------------------------+
-- |  create_user                                     |
-- +--------------------------------------------------+

CREATE PROCEDURE create_user
(
    IN param_public_id CHAR(36),
    IN param_name VARCHAR(50),
    IN param_email VARCHAR(255),
    IN param_password CHAR(60)
)
BEGIN
    INSERT INTO `user`
    (
		`public_id`,
        `name`,
        `email`,
        `password`
	)
    VALUES
    (
		UUID_TO_BIN(param_public_id),
        param_name,
        param_email,
        param_password
	);
END //

-- +--------------------------------------------------+
-- |  update_user_name                                |
-- +--------------------------------------------------+

CREATE PROCEDURE update_user_name
(
    IN param_public_id CHAR(36),
    IN param_name VARCHAR(50)
)
BEGIN
    UPDATE `user`
    SET `name` = param_name
    WHERE `public_id` = UUID_TO_BIN(param_public_id);
END //

-- +--------------------------------------------------+
-- |  update_user_email                               |
-- +--------------------------------------------------+

CREATE PROCEDURE update_user_email
(
    IN param_public_id CHAR(36),
    IN param_email VARCHAR(255)
)
BEGIN
    UPDATE `user`
    SET `email` = param_email
    WHERE `public_id` = UUID_TO_BIN(param_public_id);
END //

-- +--------------------------------------------------+
-- |  update_user_password                            |
-- +--------------------------------------------------+

CREATE PROCEDURE update_user_password
(
    IN param_public_id CHAR(36),
    IN param_password CHAR(60)
)
BEGIN
    UPDATE `user`
    SET `password` = param_password
    WHERE `public_id` = UUID_TO_BIN(param_public_id);
END //

-- +--------------------------------------------------+
-- |  update_user_profile_picture                     |
-- +--------------------------------------------------+

CREATE PROCEDURE update_user_profile_picture
(
    IN param_public_id CHAR(36),
    IN param_profile_picture_url TEXT
)
BEGIN
    UPDATE `user`
    SET `profile_picture_url` = param_profile_picture_url
    WHERE `public_id` = UUID_TO_BIN(param_public_id);
END //

-- +--------------------------------------------------+
-- |  delete_user                                     |
-- +--------------------------------------------------+

CREATE PROCEDURE delete_user
(
    IN param_public_id CHAR(36)
)
BEGIN
    DELETE FROM `user`
    WHERE `public_id` = UUID_TO_BIN(param_public_id);
END //

-- +--------------------------------------------------+
-- |  create_account                                  |
-- +--------------------------------------------------+

CREATE PROCEDURE create_account
(
    IN param_public_id CHAR(36),
    IN param_type ENUM("cash", "ewallet", "debit", "credit"),
    IN param_name VARCHAR(50),
    IN param_icon TEXT,
    IN param_is_off_budget BOOLEAN,
    IN param_cash_current_balance DECIMAL(12, 2),
    IN param_ewallet_current_balance DECIMAL(12, 2),
    IN param_ewallet_limit DECIMAL(12, 2),
    IN param_debit_current_balance DECIMAL(12, 2),
    IN param_debit_interest_rate DECIMAL(9, 6),
    IN param_debit_interest_interval ENUM("daily", "weekly", "bi-weekly", "semi-monthly", "monthly", "bi-monthly", "quarterly", "semi-annually", "annually"),
    IN param_credit_outstanding_balance DECIMAL(12, 2),
    IN param_credit_statement_balance DECIMAL(12, 2),
    IN param_credit_limit DECIMAL(12, 2),
    IN param_credit_statement_day TINYINT UNSIGNED,
    IN param_credit_payment_day TINYINT UNSIGNED,
    IN param_user_public_id CHAR(36)
)
BEGIN
    DECLARE var_account_id BIGINT UNSIGNED;
    DECLARE var_user_id BIGINT UNSIGNED;

    SELECT `id` INTO var_user_id FROM `user` WHERE `public_id` = UUID_TO_BIN(param_user_public_id);

    INSERT INTO `account`
    (
        `public_id`,
        `type`,
        `name`,
        `icon`,
        `is_off_budget`,
        `user_id`
    )
    VALUES
    (
        UUID_TO_BIN(param_public_id),
        param_type,
        param_name,
        param_icon,
        param_is_off_budget,
        var_user_id
    );

    SELECT LAST_INSERT_ID() INTO var_account_id;

    IF param_type = "cash" THEN
        INSERT INTO `cash`
        (
            `id`,
            `current_balance`
        )
        VALUES
        (
            var_account_id,
            param_cash_current_balance
        );
    END IF;
    
    IF param_type = "ewallet" THEN
        INSERT INTO `ewallet`
        (
            `id`,
            `current_balance`,
            `wallet_limit`
        )
        VALUES
        (
            var_account_id,
            param_ewallet_current_balance,
            param_ewallet_limit
        );
    END IF;
    
    IF param_type = "debit" THEN
        INSERT INTO `debit`
        (
            `id`,
            `current_balance`,
            `interest_rate`,
            `interest_interval`
        )
        VALUES
        (
            var_account_id,
            param_debit_current_balance,
            param_debit_interest_rate,
            param_debit_interest_interval
        );
    END IF;
    
    IF param_type = "credit" THEN
        INSERT INTO `credit`
        (
            `id`,
            `outstanding_balance`,
            `statement_balance`,
            `credit_limit`,
            `statement_day`,
            `payment_day`
        )
        VALUES
        (
            var_account_id,
            param_credit_outstanding_balance,
            param_credit_statement_balance,
            param_credit_limit,
            param_credit_statement_day,
            param_credit_payment_day
        );
    END IF;
END //

-- +--------------------------------------------------+
-- |  update_account                                  |
-- +--------------------------------------------------+

CREATE PROCEDURE update_account
(
    IN param_public_id CHAR(36),
    IN param_type ENUM("cash", "ewallet", "debit", "credit"),
    IN param_name VARCHAR(50),
    IN param_icon TEXT,
    IN param_is_off_budget BOOLEAN,
    IN param_cash_current_balance DECIMAL(12, 2),
    IN param_ewallet_current_balance DECIMAL(12, 2),
    IN param_ewallet_limit DECIMAL(12, 2),
    IN param_debit_current_balance DECIMAL(12, 2),
    IN param_debit_interest_rate DECIMAL(9, 6),
    IN param_debit_interest_interval ENUM("daily", "weekly", "bi-weekly", "semi-monthly", "monthly", "bi-monthly", "quarterly", "semi-annually", "annually"),
    IN param_credit_outstanding_balance DECIMAL(12, 2),
    IN param_credit_statement_balance DECIMAL(12, 2),
    IN param_credit_limit DECIMAL(12, 2),
    IN param_credit_statement_day TINYINT UNSIGNED,
    IN param_credit_payment_day TINYINT UNSIGNED
)
BEGIN
    DECLARE var_account_id BIGINT UNSIGNED;

    SELECT `id` INTO var_account_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_public_id);

    UPDATE `account`
    SET `name` = param_name,
        `icon` = param_icon,
        `is_off_budget` = param_is_off_budget
    WHERE `id` = var_account_id;

    IF param_type = "cash" THEN
        UPDATE `cash`
        SET `current_balance` = param_cash_current_balance
        WHERE `id` = var_account_id;
    END IF;
    
    IF param_type = "ewallet" THEN
        UPDATE `ewallet`
        SET `current_balance` = param_ewallet_current_balance,
            `wallet_limit` = param_ewallet_limit
        WHERE `id` = var_account_id;
    END IF;
    
    IF param_type = "debit" THEN
        UPDATE `debit`
        SET `current_balance` = param_debit_current_balance,
            `interest_rate` = param_debit_interest_rate,
            `interest_interval` = param_debit_interest_interval
        WHERE `id` = var_account_id;
    END IF;
    
    IF param_type = "credit" THEN
        UPDATE `credit`
        SET `outstanding_balance` = param_credit_outstanding_balance,
            `statement_balance` = param_credit_statement_balance,
            `credit_limit` = param_credit_limit,
            `statement_day` = param_credit_statement_day,
            `payment_day` = param_credit_payment_day
        WHERE `id` = var_account_id;
    END IF;
END //

-- +--------------------------------------------------+
-- |  delete_account                                  |
-- +--------------------------------------------------+

CREATE PROCEDURE delete_account
(
    IN param_public_id CHAR(36)
)
BEGIN
    UPDATE `account`
    SET `deleted_at` = CURRENT_TIMESTAMP
    WHERE `public_id` = UUID_TO_BIN(param_public_id);
END //

-- +--------------------------------------------------+
-- |  create_category                                 |
-- +--------------------------------------------------+

CREATE PROCEDURE create_category
(
    IN param_public_id CHAR(36),
    IN param_type ENUM("income", "expense", "goal", "loan", "lending"),
    IN param_name VARCHAR(50),
    IN param_icon TEXT,
    IN param_is_recurring_income BOOLEAN,
    IN param_income_payor VARCHAR(50),
    IN param_amount_to_receive DECIMAL(12, 2),
    IN param_income_destination_public_id CHAR(36),
    IN param_income_start_date DATETIME,
    IN param_income_end_date DATETIME,
    IN param_income_interval ENUM("daily", "weekly", "bi-weekly", "semi-monthly", "monthly", "bi-monthly", "quarterly", "semi-annually", "annually"),
    IN param_budget_amount DECIMAL(12, 2),
    IN param_budget_source_public_id CHAR(36),
    IN param_is_rolled_over BOOLEAN,
    IN param_rollover_amount DECIMAL(12, 2),
    IN param_is_recurring_expense BOOLEAN,
    IN param_expense_payee VARCHAR(50),
    IN param_amount_to_pay DECIMAL(12, 2),
    IN param_expense_start_date DATETIME,
    IN param_expense_end_date DATETIME,
    IN param_expense_interval ENUM("daily", "weekly", "bi-weekly", "semi-monthly", "monthly", "bi-monthly", "quarterly", "semi-annually", "annually"),
    IN param_goal_target_amount DECIMAL(12, 2),
    IN param_goal_target_date DATETIME,
    IN param_loaned_amount DECIMAL(12, 2),
    IN param_loan_destination_public_id CHAR(36),
    IN param_loan_due_date DATETIME,
    IN param_lent_amount DECIMAL(12, 2),
    IN param_lending_source_public_id CHAR(36),
    IN param_lending_due_date DATETIME,
    IN param_user_public_id CHAR(36)
)
BEGIN
    DECLARE var_category_id BIGINT UNSIGNED;
    DECLARE var_income_destination_id BIGINT UNSIGNED;
    DECLARE var_budget_source_id BIGINT UNSIGNED;
    DECLARE var_loan_destination_id BIGINT UNSIGNED;
    DECLARE var_lending_source_id BIGINT UNSIGNED;
    DECLARE var_user_id BIGINT UNSIGNED;

    SELECT `id` INTO var_income_destination_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_income_destination_public_id);
    SELECT `id` INTO var_budget_source_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_budget_source_public_id);
    SELECT `id` INTO var_loan_destination_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_loan_destination_public_id);
    SELECT `id` INTO var_lending_source_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_lending_source_public_id);
    SELECT `id` INTO var_user_id FROM `user` WHERE `public_id` = UUID_TO_BIN(param_user_public_id);

    INSERT INTO `category`
    (
        `public_id`,
        `type`,
        `name`,
        `icon`,
        `user_id`
    )
    VALUES
    (
        UUID_TO_BIN(param_public_id),
        param_type,
        param_name,
        param_icon,
        var_user_id
    );

    SELECT LAST_INSERT_ID() INTO var_category_id;

    IF param_type = "income" THEN
        INSERT INTO `income`
        (
            `id`,
            `is_recurring`,
            `payor`,
            `amount_to_receive`,
            `destination_id`,
            `start_date`,
            `end_date`,
            `interval`
        )
        VALUES
        (
            var_category_id,
            param_is_recurring_income,
            param_income_payor,
            param_amount_to_receive,
            var_income_destination_id,
            param_income_start_date,
            param_income_end_date,
            param_income_interval
        );
    END IF;

    IF param_type = "expense" THEN
        INSERT INTO `expense`
        (
            `id`,
            `budget_amount`,
            `budget_source_id`,
            `is_rolled_over`,
            `rollover_amount`,
            `is_recurring`,
            `payee`,
            `amount_to_pay`,
            `start_date`,
            `end_date`,
            `interval`
        )
        VALUES
        (
            var_category_id,
            param_budget_amount,
            var_budget_source_id,
            param_is_rolled_over,
            param_rollover_amount,
            param_is_recurring_expense,
            param_expense_payee,
            param_amount_to_pay,
            param_expense_start_date,
            param_expense_end_date,
            param_expense_interval
        );
    END IF;

    IF param_type = "goal" THEN
        INSERT INTO `goal`
        (
            `id`,
            `target_amount`,
            `target_date`
        )
        VALUES
        (
            var_category_id,
            param_goal_target_amount,
            param_goal_target_date
        );
    END IF;

    IF param_type = "loan" THEN
        INSERT INTO `loan`
        (
            `id`,
            `loaned_amount`,
            `destination_id`,
            `due_date`
        )
        VALUES
        (
            var_category_id,
            param_loaned_amount,
            var_loan_destination_id,
            param_loan_due_date
        );
    END IF;

    IF param_type = "lending" THEN
        INSERT INTO `lending`
        (
            `id`,
            `lent_amount`,
            `source_id`,
            `due_date`
        )
        VALUES
        (
            var_category_id,
            param_lent_amount,
            var_lending_source_id,
            param_lending_due_date
        );
    END IF;
END //

-- +--------------------------------------------------+
-- |  update_category                                 |
-- +--------------------------------------------------+

CREATE PROCEDURE update_category
(
    IN param_public_id CHAR(36),
    IN param_type ENUM("income", "expense", "goal", "loan", "lending"),
    IN param_name VARCHAR(50),
    IN param_icon TEXT,
    IN param_is_recurring_income BOOLEAN,
    IN param_income_payor VARCHAR(50),
    IN param_amount_to_receive DECIMAL(12, 2),
    IN param_income_destination_public_id CHAR(36),
    IN param_income_start_date DATETIME,
    IN param_income_end_date DATETIME,
    IN param_income_interval ENUM("daily", "weekly", "bi-weekly", "semi-monthly", "monthly", "bi-monthly", "quarterly", "semi-annually", "annually"),
    IN param_budget_amount DECIMAL(12, 2),
    IN param_budget_source_public_id CHAR(36),
    IN param_is_rolled_over BOOLEAN,
    IN param_rollover_amount DECIMAL(12, 2),
    IN param_is_recurring_expense BOOLEAN,
    IN param_expense_payee VARCHAR(50),
    IN param_amount_to_pay DECIMAL(12, 2),
    IN param_expense_start_date DATETIME,
    IN param_expense_end_date DATETIME,
    IN param_expense_interval ENUM("daily", "weekly", "bi-weekly", "semi-monthly", "monthly", "bi-monthly", "quarterly", "semi-annually", "annually"),
    IN param_goal_target_amount DECIMAL(12, 2),
    IN param_goal_target_date DATETIME,
    IN param_loaned_amount DECIMAL(12, 2),
    IN param_loan_destination_public_id CHAR(36),
    IN param_loan_due_date DATETIME,
    IN param_lent_amount DECIMAL(12, 2),
    IN param_lending_source_public_id CHAR(36),
    IN param_lending_due_date DATETIME
)
BEGIN
    DECLARE var_category_id BIGINT UNSIGNED;
    DECLARE var_income_destination_id BIGINT UNSIGNED;
    DECLARE var_budget_source_id BIGINT UNSIGNED;
    DECLARE var_loan_destination_id BIGINT UNSIGNED;
    DECLARE var_lending_source_id BIGINT UNSIGNED;

    SELECT `id` INTO var_category_id FROM `category` WHERE `public_id` = UUID_TO_BIN(param_public_id);
    SELECT `id` INTO var_income_destination_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_income_destination_public_id);
    SELECT `id` INTO var_budget_source_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_budget_source_public_id);
    SELECT `id` INTO var_loan_destination_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_loan_destination_public_id);
    SELECT `id` INTO var_lending_source_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_lending_source_public_id);

    UPDATE `category`
    SET `name` = param_name,
        `icon` = param_icon
    WHERE `id` = var_category_id;

    IF param_type = "income" THEN
        UPDATE `income`
        SET `is_recurring` = param_is_recurring_income,
            `payor` = param_income_payor,
            `amount_to_receive` = param_amount_to_receive,
            `destination_id` = var_income_destination_id,
            `start_date` = param_income_start_date,
            `end_date` = param_income_end_date,
            `interval` = param_income_interval
        WHERE `id` = var_category_id;
    END IF;
    
    IF param_type = "expense" THEN
        UPDATE `expense`
        SET `budget_amount` = param_budget_amount,
            `budget_source_id` = var_budget_source_id,
            `is_rolled_over` = param_is_rolled_over,
            `rollover_amount` = param_rollover_amount,
            `is_recurring` = param_is_recurring_expense,
            `payee` = param_expense_payee,
            `amount_to_pay` = param_amount_to_pay,
            `start_date` = param_expense_start_date,
            `end_date` = param_expense_end_date,
            `interval` = param_expense_interval
        WHERE `id` = var_category_id;
    END IF;
    
    IF param_type = "goal" THEN
        UPDATE `goal`
        SET `target_amount` = param_goal_target_amount,
            `target_date` = param_goal_target_date
        WHERE `id` = var_category_id;
    END IF;
    
    IF param_type = "loan" THEN
        UPDATE `loan`
        SET `loaned_amount` = param_loaned_amount,
            `destination_id` = var_loan_destination_id,
            `due_date` = param_loan_due_date
        WHERE `id` = var_category_id;
    END IF;
    
    IF param_type = "lending" THEN
        UPDATE `lending`
        SET `lent_amount` = param_lent_amount,
            `source_id` = var_lending_source_id,
            `due_date` = param_lending_due_date
        WHERE `id` = var_category_id;
    END IF;
END //

-- +--------------------------------------------------+
-- |  delete_category                                 |
-- +--------------------------------------------------+

CREATE PROCEDURE delete_category
(
    IN param_public_id CHAR(36)
)
BEGIN
    UPDATE `category`
    SET `deleted_at` = CURRENT_TIMESTAMP
    WHERE `public_id` = UUID_TO_BIN(param_public_id);
END //

-- +--------------------------------------------------+
-- |  handle_account_balances                         |
-- +--------------------------------------------------+

CREATE PROCEDURE handle_account_balances
(
    IN param_transaction_type ENUM("inflow", "outflow", "transfer"),
    IN param_transaction_amount DECIMAL(12, 2),
    IN param_source_account_id BIGINT UNSIGNED,
    IN param_destination_account_id BIGINT UNSIGNED
)
BEGIN
    DECLARE var_source_account_type ENUM("cash", "ewallet", "debit", "credit");
    DECLARE var_destination_account_type ENUM("cash", "ewallet", "debit", "credit");

    SELECT `type` INTO var_source_account_type FROM `account` WHERE `id` = param_source_account_id;
    SELECT `type` INTO var_destination_account_type FROM `account` WHERE `id` = param_destination_account_id;

    IF param_transaction_type = "inflow" THEN
        IF var_destination_account_type = "cash" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_destination_account_type = "ewallet" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_destination_account_type = "debit" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_destination_account_type = "credit" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
    END IF;

    IF param_transaction_type = "outflow" THEN
        IF var_source_account_type = "cash" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
        END IF;
        IF var_source_account_type = "ewallet" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
        END IF;
        IF var_source_account_type = "debit" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
        END IF;
        IF var_source_account_type = "credit" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + param_transaction_amount WHERE `id` = param_source_account_id;
        END IF;
    END IF;

    IF param_transaction_type = "transfer" THEN
        IF var_source_account_type = "cash" AND var_destination_account_type = "cash" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `cash` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "cash" AND var_destination_account_type = "ewallet" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `ewallet` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "cash" AND var_destination_account_type = "debit" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `debit` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "cash" AND var_destination_account_type = "credit" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "ewallet" AND var_destination_account_type = "cash" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `cash` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "ewallet" AND var_destination_account_type = "ewallet" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `ewallet` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "ewallet" AND var_destination_account_type = "debit" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `debit` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "ewallet" AND var_destination_account_type = "credit" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "debit" AND var_destination_account_type = "cash" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `cash` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "debit" AND var_destination_account_type = "ewallet" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `ewallet` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "debit" AND var_destination_account_type = "debit" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `debit` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "debit" AND var_destination_account_type = "credit" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` - param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "credit" AND var_destination_account_type = "cash" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `cash` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "credit" AND var_destination_account_type = "ewallet" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `ewallet` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "credit" AND var_destination_account_type = "debit" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `debit` SET `current_balance` = `current_balance` + param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
        IF var_source_account_type = "credit" AND var_destination_account_type = "credit" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + param_transaction_amount WHERE `id` = param_source_account_id;
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - param_transaction_amount WHERE `id` = param_destination_account_id;
        END IF;
    END IF;
END //

-- +--------------------------------------------------+
-- |  rollback_account_balances                       |
-- +--------------------------------------------------+

CREATE PROCEDURE rollback_account_balances
(
    IN param_transaction_id BIGINT UNSIGNED
)
BEGIN
    DECLARE var_transaction_type ENUM("inflow", "outflow", "transfer");
    DECLARE var_transaction_amount DECIMAL(12, 2);
    DECLARE var_source_account_id BIGINT UNSIGNED;
    DECLARE var_source_account_type ENUM("cash", "ewallet", "debit", "credit");
    DECLARE var_destination_account_id BIGINT UNSIGNED;
    DECLARE var_destination_account_type ENUM("cash", "ewallet", "debit", "credit");

    SELECT `type`, `amount`
    INTO var_transaction_type, var_transaction_amount
    FROM `transaction`
    WHERE `id` = param_transaction_id;

    IF var_transaction_type = "inflow" THEN
        SELECT i.`destination_id`, a.`type`
        INTO var_destination_account_id, var_destination_account_type
        FROM `inflow` AS i
        INNER JOIN `account` AS a ON i.`destination_id` = a.`id`
        WHERE i.`id` = param_transaction_id;

        IF var_destination_account_type = "cash" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_destination_account_type = "ewallet" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_destination_account_type = "debit" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_destination_account_type = "credit" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
    END IF;

    IF var_transaction_type = "outflow" THEN
        SELECT o.`source_id`, a.`type`
        INTO var_source_account_id, var_source_account_type
        FROM `outflow` AS o
        INNER JOIN `account` AS a ON o.`source_id` = a.`id`
        WHERE o.`id` = param_transaction_id;

        IF var_source_account_type = "cash" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
        END IF;
        IF var_source_account_type = "ewallet" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
        END IF;
        IF var_source_account_type = "debit" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
        END IF;
        IF var_source_account_type = "credit" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - var_transaction_amount WHERE `id` = var_source_account_id;
        END IF;
    END IF;

    IF var_transaction_type = "transfer" THEN
        SELECT tr.`source_id`, sa.`type`, tr.`destination_id`, da.`type`
        INTO var_source_account_id, var_source_account_type, var_destination_account_id, var_destination_account_type
        FROM `transfer` AS tr
        INNER JOIN `account` AS sa ON tr.`source_id` = sa.`id`
        INNER JOIN `account` AS da ON tr.`destination_id` = da.`id`
        WHERE tr.`id` = param_transaction_id;

        IF var_source_account_type = "cash" AND var_destination_account_type = "cash" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `cash` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "cash" AND var_destination_account_type = "ewallet" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `ewallet` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "cash" AND var_destination_account_type = "debit" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `debit` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "cash" AND var_destination_account_type = "credit" THEN
            UPDATE `cash` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "ewallet" AND var_destination_account_type = "cash" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `cash` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "ewallet" AND var_destination_account_type = "ewallet" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `ewallet` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "ewallet" AND var_destination_account_type = "debit" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `debit` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "ewallet" AND var_destination_account_type = "credit" THEN
            UPDATE `ewallet` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "debit" AND var_destination_account_type = "cash" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `cash` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "debit" AND var_destination_account_type = "ewallet" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `ewallet` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "debit" AND var_destination_account_type = "debit" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `debit` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "debit" AND var_destination_account_type = "credit" THEN
            UPDATE `debit` SET `current_balance` = `current_balance` + var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "credit" AND var_destination_account_type = "cash" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `cash` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "credit" AND var_destination_account_type = "ewallet" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `ewallet` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "credit" AND var_destination_account_type = "debit" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `debit` SET `current_balance` = `current_balance` - var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
        IF var_source_account_type = "credit" AND var_destination_account_type = "credit" THEN
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` - var_transaction_amount WHERE `id` = var_source_account_id;
            UPDATE `credit` SET `outstanding_balance` = `outstanding_balance` + var_transaction_amount WHERE `id` = var_destination_account_id;
        END IF;
    END IF;
END //

-- +--------------------------------------------------+
-- |  create_transaction                              |
-- +--------------------------------------------------+

CREATE PROCEDURE create_transaction
(
    IN param_public_id CHAR(36),
    IN param_type ENUM("inflow", "outflow", "transfer"),
    IN param_date DATETIME,
    IN param_amount DECIMAL(12, 2),
    IN param_category_public_id CHAR(36),
    IN param_notes TEXT,
    IN param_inflow_payor VARCHAR(50),
    IN param_inflow_destination_public_id CHAR(36),
    IN param_outflow_payee VARCHAR(50),
    IN param_outflow_source_public_id CHAR(36),
    IN param_transfer_source_public_id CHAR(36),
    IN param_transfer_destination_public_id CHAR(36),
    IN param_user_public_id CHAR(36)
)
BEGIN
    DECLARE var_transaction_id BIGINT UNSIGNED;
    DECLARE var_category_id BIGINT UNSIGNED;
    DECLARE var_inflow_destination_id BIGINT UNSIGNED;
    DECLARE var_outflow_source_id BIGINT UNSIGNED;
    DECLARE var_transfer_source_id BIGINT UNSIGNED;
    DECLARE var_transfer_destination_id BIGINT UNSIGNED;
    DECLARE var_user_id BIGINT UNSIGNED;

    SELECT `id` INTO var_category_id FROM `category` WHERE `public_id` = UUID_TO_BIN(param_category_public_id);
    SELECT `id` INTO var_inflow_destination_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_inflow_destination_public_id);
    SELECT `id` INTO var_outflow_source_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_outflow_source_public_id);
    SELECT `id` INTO var_transfer_source_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_transfer_source_public_id);
    SELECT `id` INTO var_transfer_destination_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_transfer_destination_public_id);
    SELECT `id` INTO var_user_id FROM `user` WHERE `public_id` = UUID_TO_BIN(param_user_public_id);

    INSERT INTO `transaction`
    (
        `public_id`,
        `type`,
        `date`,
        `amount`,
        `category_id`,
        `notes`,
        `user_id`
    )
    VALUES
    (
        UUID_TO_BIN(param_public_id),
        param_type,
        param_date,
        param_amount,
        var_category_id,
        param_notes,
        var_user_id
    );

    SELECT LAST_INSERT_ID() INTO var_transaction_id;

    IF param_type = "inflow" THEN
        INSERT INTO `inflow`
        (
            `id`,
            `payor`,
            `destination_id`
        )
        VALUES
        (
            var_transaction_id,
            param_inflow_payor,
            var_inflow_destination_id
        );

        CALL handle_account_balances
        (
            param_type,
            param_amount,
            NULL,
            var_inflow_destination_id
        );
    END IF;

    IF param_type = "outflow" THEN
        INSERT INTO `outflow`
        (
            `id`,
            `payee`,
            `source_id`
        )
        VALUES
        (
            var_transaction_id,
            param_outflow_payee,
            var_outflow_source_id
        );
        
        CALL handle_account_balances
        (
            param_type,
            param_amount,
            var_outflow_source_id,
            NULL
        );
    END IF;

    IF param_type = "transfer" THEN
        INSERT INTO `transfer`
        (
            `id`,
            `source_id`,
            `destination_id`
        )
        VALUES
        (
            var_transaction_id,
            var_transfer_source_id,
            var_transfer_destination_id
        );
        
        CALL handle_account_balances
        (
            param_type,
            param_amount,
            var_transfer_source_id,
            var_transfer_destination_id
        );
    END IF;
END //

-- +--------------------------------------------------+
-- |  update_transaction                              |
-- +--------------------------------------------------+

CREATE PROCEDURE update_transaction
(
    IN param_public_id CHAR(36),
    IN param_type ENUM("inflow", "outflow", "transfer"),
    IN param_date DATETIME,
    IN param_amount DECIMAL(12, 2),
    IN param_category_public_id CHAR(36),
    IN param_notes TEXT,
    IN param_inflow_payor VARCHAR(50),
    IN param_inflow_destination_public_id CHAR(36),
    IN param_outflow_payee VARCHAR(50),
    IN param_outflow_source_public_id CHAR(36),
    IN param_transfer_source_public_id CHAR(36),
    IN param_transfer_destination_public_id CHAR(36)
)
BEGIN
    DECLARE var_transaction_id BIGINT UNSIGNED;
    DECLARE var_category_id BIGINT UNSIGNED;
    DECLARE var_inflow_destination_id BIGINT UNSIGNED;
    DECLARE var_outflow_source_id BIGINT UNSIGNED;
    DECLARE var_transfer_source_id BIGINT UNSIGNED;
    DECLARE var_transfer_destination_id BIGINT UNSIGNED;

    SELECT `id` INTO var_transaction_id FROM `transaction` WHERE `public_id` = UUID_TO_BIN(param_public_id);
    SELECT `id` INTO var_category_id FROM `category` WHERE `public_id` = UUID_TO_BIN(param_category_public_id);
    SELECT `id` INTO var_inflow_destination_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_inflow_destination_public_id);
    SELECT `id` INTO var_outflow_source_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_outflow_source_public_id);
    SELECT `id` INTO var_transfer_source_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_transfer_source_public_id);
    SELECT `id` INTO var_transfer_destination_id FROM `account` WHERE `public_id` = UUID_TO_BIN(param_transfer_destination_public_id);

    CALL rollback_account_balances(var_transaction_id);

    UPDATE `transaction`
    SET `date` = param_date,
        `amount` = param_amount,
        `category_id` = var_category_id,
        `notes` = param_notes
    WHERE `id` = var_transaction_id;

    IF param_type = "inflow" THEN
        UPDATE `inflow`
        SET `payor` = param_inflow_payor,
            `destination_id` = var_inflow_destination_id
        WHERE `id` = var_transaction_id;

        CALL handle_account_balances
        (
            param_type,
            param_amount,
            NULL,
            var_inflow_destination_id
        );
    END IF;

    IF param_type = "outflow" THEN
        UPDATE `outflow`
        SET `payee` = param_outflow_payee,
            `source_id` = var_outflow_source_id
        WHERE `id` = var_transaction_id;
        
        CALL handle_account_balances
        (
            param_type,
            param_amount,
            var_outflow_source_id,
            NULL
        );
    END IF;

    IF param_type = "transfer" THEN
        UPDATE `transfer`
        SET `source_id` = var_transfer_source_id,
            `destination_id` = var_transfer_destination_id
        WHERE `id` = var_transaction_id;
        
        CALL handle_account_balances
        (
            param_type,
            param_amount,
            var_transfer_source_id,
            var_transfer_destination_id
        );
    END IF;
END //

-- +--------------------------------------------------+
-- |  delete_transaction                              |
-- +--------------------------------------------------+

CREATE PROCEDURE delete_transaction
(
    IN param_public_id CHAR(36)
)
BEGIN
    DECLARE var_transaction_id BIGINT UNSIGNED;

    SELECT `id` INTO var_transaction_id FROM `transaction` WHERE `public_id` = UUID_TO_BIN(param_public_id);

    CALL rollback_account_balances(var_transaction_id);

    UPDATE `transaction`
    SET `deleted_at` = CURRENT_TIMESTAMP
    WHERE `id` = var_transaction_id;
END //

DELIMITER ;