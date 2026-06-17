USE `db_fundsy`;

CALL create_user(uuid(), 'juan', 'juan.delacruz@gmail.com', '$2b$10$cS4W.zBLemTNcb/dbG5X1.gHgL3BFFIAD.4UthPH3PUnnxaLWTEm6'); -- password: asAS12!@
SELECT BIN_TO_UUID(`public_id`) INTO @user1_id FROM `user` WHERE `id` = LAST_INSERT_ID();
CALL create_user(uuid(), 'joana', 'joana.cruz@example.com', '$2b$10$ohPJ0gizPeuFUyxp3NcDauEC8yhqwx6Kcut04rsOtm2LDyNnYXKAu'); -- password: asAS12!@
SELECT BIN_TO_UUID(`public_id`) INTO @user2_id FROM `user` WHERE `id` = LAST_INSERT_ID();

CALL create_account(uuid(), "cash", "Wallet", NULL, FALSE, 1500.00, NULL, NULL, 50000.75, NULL, NULL, NULL, NULL, NULL, NULL, NULL, @user1_id);
SELECT BIN_TO_UUID(`public_id`) INTO @account1_id FROM `account` WHERE `id` = LAST_INSERT_ID();
CALL create_account(uuid(), "debit", "Landbank", NULL, FALSE, NULL, NULL, NULL, 50000.75, 0.0005, "annually", NULL, NULL, NULL, NULL, NULL, @user1_id);
SELECT BIN_TO_UUID(`public_id`) INTO @account2_id FROM `account` WHERE `id` = LAST_INSERT_ID();
CALL create_account(uuid(), "ewallet", "GCash", NULL, FALSE, NULL, 5150.25, 100000.00, 50000.75, 0.0005, "annually", NULL, NULL, NULL, NULL, NULL, @user2_id);
SELECT BIN_TO_UUID(`public_id`) INTO @account3_id FROM `account` WHERE `id` = LAST_INSERT_ID();

CALL create_category(uuid(), "income", "Salary", NULL, TRUE, "Employer", 25000.00, @account2_id, NOW(), NOW() + INTERVAL 3 MONTH, "weekly", 1000.00, NULL, FALSE, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, @user1_id);
SELECT BIN_TO_UUID(`public_id`) INTO @category1_id FROM `category` WHERE `id` = LAST_INSERT_ID();
CALL create_category(uuid(), "goal", "Laptop", NULL, TRUE, "Employer", 25000.00, "dc28aacd-6845-11f1-9009-bcfce78ea964", NOW(), NOW() + INTERVAL 3 MONTH, "weekly", 1000.00, NULL, FALSE, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 67999.99, NOW() + INTERVAL 6 MONTH, NULL, NULL, NULL, NULL, NULL, NULL, @user2_id);
SELECT BIN_TO_UUID(`public_id`) INTO @category2_id FROM `category` WHERE `id` = LAST_INSERT_ID();
CALL create_category(uuid(), "expense", "Utilities", NULL, TRUE, "Employer", 25000.00, "dc28aacd-6845-11f1-9009-bcfce78ea964", NOW(), NOW() + INTERVAL 3 MONTH, "weekly", 1000.00, @account3_id, FALSE, NULL, TRUE, "MERALCO", 1000.00, NOW(), NULL, "monthly", NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, @user2_id);
SELECT BIN_TO_UUID(`public_id`) INTO @category3_id FROM `category` WHERE `id` = LAST_INSERT_ID();

CALL create_transaction(uuid(), "inflow", NOW(), 10000.00, @category1_id, "My first salary", "Employer", @account2_id, "MERALCO", "dc2b05a2-6845-11f1-9009-bcfce78ea964", 'dc28aacd-6845-11f1-9009-bcfce78ea964', 'b8435b69-6843-11f1-9009-bcfce78ea964', @user1_id);
SELECT BIN_TO_UUID(`public_id`) INTO @transaction1_id FROM `transaction` WHERE `id` = LAST_INSERT_ID();
CALL create_transaction(uuid(), "outflow", NOW(), 1000.00, @category3_id, "Electricity", "Employer", "dc28aacd-6845-11f1-9009-bcfce78ea964", "MERALCO", @account3_id, 'dc28aacd-6845-11f1-9009-bcfce78ea964', 'b8435b69-6843-11f1-9009-bcfce78ea964', @user2_id);
SELECT BIN_TO_UUID(`public_id`) INTO @transaction2_id FROM `transaction` WHERE `id` = LAST_INSERT_ID();
CALL create_transaction(uuid(), "transfer", NOW(), 2500.00, NULL, "Transportation funds", "Employer", "dc28aacd-6845-11f1-9009-bcfce78ea964", "MERALCO", "dc2b05a2-6845-11f1-9009-bcfce78ea964", @account2_id, @account1_id, @user1_id);
SELECT BIN_TO_UUID(`public_id`) INTO @transaction3_id FROM `transaction` WHERE `id` = LAST_INSERT_ID();

SELECT * FROM users;
SELECT * FROM accounts;
SELECT * FROM categories;
SELECT * FROM transactions;