CREATE DATABASE IF NOT EXISTS `db_fundsy`;
USE `db_fundsy`;

CREATE TABLE IF NOT EXISTS `user` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `public_id` BINARY(16) NOT NULL,
    `name` VARCHAR(50) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `password` CHAR(60) NOT NULL,
    `profile_picture_url` TEXT,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `modified_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `uq_user_public_id` UNIQUE (`public_id`),
    CONSTRAINT `uq_user_email` UNIQUE (`email`)
);

CREATE TABLE IF NOT EXISTS `account` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `public_id` BINARY(16) NOT NULL,
    `type` ENUM("cash", "ewallet", "debit", "credit") NOT NULL,
    `name` VARCHAR(50) NOT NULL,
    `icon` TEXT,
    `is_off_budget` BOOLEAN NOT NULL DEFAULT FALSE,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `modified_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted_at` DATETIME,
    CONSTRAINT `uq_account_public_id` UNIQUE (`public_id`),
    CONSTRAINT `fk_account_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `cash` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `current_balance` DECIMAL(12, 2) NOT NULL,
    CONSTRAINT `fk_cash_account` FOREIGN KEY (`id`) REFERENCES `account` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `ewallet` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `current_balance` DECIMAL(12, 2) NOT NULL,
    `wallet_limit` DECIMAL(12, 2),
    CONSTRAINT `chk_ewallet_limit` CHECK (`current_balance` <= `wallet_limit`),
    CONSTRAINT `fk_ewallet_account` FOREIGN KEY (`id`) REFERENCES `account` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `debit` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `current_balance` DECIMAL(12, 2) NOT NULL,
    `interest_rate` DECIMAL(9, 6),
    `interest_interval` ENUM("daily", "weekly", "bi-weekly", "semi-monthly", "monthly", "bi-monthly", "quarterly", "semi-annually", "annually"),
    CONSTRAINT `fk_debit_account` FOREIGN KEY (`id`) REFERENCES `account` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `credit` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `outstanding_balance` DECIMAL(12, 2) NOT NULL,
    `statement_balance` DECIMAL(12, 2) NOT NULL,
    `credit_limit` DECIMAL(12, 2) NOT NULL,
    `statement_day` TINYINT UNSIGNED NOT NULL,
    `payment_day` TINYINT UNSIGNED NOT NULL,
    CONSTRAINT `chk_credit_limit` CHECK (`outstanding_balance` <= `credit_limit`),
    CONSTRAINT `chk_credit_statement` CHECK (`statement_day` >= 1 AND `statement_day` <= 31),
    CONSTRAINT `chk_credit_payment` CHECK (`payment_day` >= 1),
    CONSTRAINT `fk_credit_account` FOREIGN KEY (`id`) REFERENCES `account` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `category` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `public_id` BINARY(16) NOT NULL,
    `type` ENUM("income", "expense", "goal", "loan", "lending") NOT NULL,
    `name` VARCHAR(50) NOT NULL,
    `icon` TEXT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `modified_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted_at` DATETIME,
    CONSTRAINT `uq_category_public_id` UNIQUE (`public_id`),
    CONSTRAINT `fk_category_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `income` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `is_recurring` BOOLEAN NOT NULL DEFAULT FALSE,
    `payor` VARCHAR(50),
    `amount_to_receive` DECIMAL(12, 2),
    `destination_id` BIGINT UNSIGNED,
    `start_date` DATETIME,
    `end_date` DATETIME,
    `interval` ENUM("daily", "weekly", "bi-weekly", "semi-monthly", "monthly", "bi-monthly", "quarterly", "semi-annually", "annually"),
    CONSTRAINT `fk_income_account` FOREIGN KEY (`destination_id`) REFERENCES `account` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_income_category` FOREIGN KEY (`id`) REFERENCES `category` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `expense` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `budget_amount` DECIMAL(12, 2) NOT NULL,
    `budget_source_id` BIGINT UNSIGNED,
    `is_rolled_over` BOOLEAN NOT NULL DEFAULT FALSE,
    `rollover_amount` DECIMAL(12, 2),
    `is_recurring` BOOLEAN NOT NULL DEFAULT FALSE,
    `payee` VARCHAR(50),
    `amount_to_pay` DECIMAL(12, 2),
    `start_date` DATETIME,
    `end_date` DATETIME,
    `interval` ENUM("daily", "weekly", "bi-weekly", "semi-monthly", "monthly", "bi-monthly", "quarterly", "semi-annually", "annually"),
    CONSTRAINT `fk_expense_account` FOREIGN KEY (`budget_source_id`) REFERENCES `account` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_expense_category` FOREIGN KEY (`id`) REFERENCES `category` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `goal` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `target_amount` DECIMAL(12, 2) NOT NULL,
    `target_date` DATETIME,
    CONSTRAINT `fk_goal_category` FOREIGN KEY (`id`) REFERENCES `category` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `loan` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `loaned_amount` DECIMAL(12, 2) NOT NULL,
    `destination_id` BIGINT UNSIGNED,
    `due_date` DATETIME,
    CONSTRAINT `fk_loan_account` FOREIGN KEY (`destination_id`) REFERENCES `account` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_loan_category` FOREIGN KEY (`id`) REFERENCES `category` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `lending` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `lent_amount` DECIMAL(12, 2) NOT NULL,
    `source_id` BIGINT UNSIGNED,
    `due_date` DATETIME,
    CONSTRAINT `fk_lending_account` FOREIGN KEY (`source_id`) REFERENCES `account` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_lending_category` FOREIGN KEY (`id`) REFERENCES `category` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `transaction` (
    `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    `public_id` BINARY(16) NOT NULL,
    `type` ENUM("inflow", "outflow", "transfer") NOT NULL,
    `date` DATETIME NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `category_id` BIGINT UNSIGNED,
    `notes` TEXT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `modified_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted_at` DATETIME,
    CONSTRAINT `uq_transaction_public_id` UNIQUE (`public_id`),
    CONSTRAINT `fk_transaction_category` FOREIGN KEY (`category_id`) REFERENCES `category` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_transaction_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `inflow` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `payor` VARCHAR(50),
    `destination_id` BIGINT UNSIGNED,
    CONSTRAINT `fk_inflow_account` FOREIGN KEY (`destination_id`) REFERENCES `account` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_inflow_transaction` FOREIGN KEY (`id`) REFERENCES `transaction` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `outflow` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `payee` VARCHAR(50),
    `source_id` BIGINT UNSIGNED,
    CONSTRAINT `fk_outflow_account` FOREIGN KEY (`source_id`) REFERENCES `account` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_outflow_transaction` FOREIGN KEY (`id`) REFERENCES `transaction` (`id`) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS `transfer` (
    `id` BIGINT UNSIGNED PRIMARY KEY,
    `source_id` BIGINT UNSIGNED,
    `destination_id` BIGINT UNSIGNED,
    CONSTRAINT `fk_transfer_source_account` FOREIGN KEY (`source_id`) REFERENCES `account` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_transfer_destination_account` FOREIGN KEY (`destination_id`) REFERENCES `account` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_transfer_transaction` FOREIGN KEY (`id`) REFERENCES `transaction` (`id`) ON DELETE CASCADE
);