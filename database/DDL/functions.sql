USE `db_fundsy`;
DELIMITER //

CREATE FUNCTION get_total_amount_allocated
(
    param_year YEAR,
    param_month TINYINT,
    param_user_id BINARY(16)
)
RETURNS DECIMAL(10, 2)
NOT DETERMINISTIC
READS SQL DATA
BEGIN
	DECLARE total_amount DECIMAL(10, 2);
    
    SELECT CAST(SUM(er.`amount_allocated`) AS DECIMAL(10, 2))
    INTO total_amount
    FROM `expense_record` AS er
    INNER JOIN `category` AS c ON er.`category_id` = c.`id`
    INNER JOIN `category_group` AS cg ON c.`category_group_id` = cg.`id`
    WHERE er.`year` = param_year
    AND er.`month` = param_month
    AND cg.`user_id` = param_user_id
    AND cg.`is_removed` = FALSE
    AND c.`is_removed` = FALSE;
    
    RETURN total_amount;
END //

CREATE FUNCTION check_amount_allocated
(
    param_amount DECIMAL(10, 2),
    param_user_id BINARY(16)
)
RETURNS BOOLEAN
NOT DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE income DECIMAL(10, 2);
    DECLARE allocated DECIMAL(10, 2);
    DECLARE unallocated DECIMAL(10, 2);

    SELECT `monthly_income` INTO income FROM `user` WHERE `id` = param_user_id;
    SET allocated = get_total_amount_allocated(YEAR(CURDATE()), MONTH(CURDATE()), param_user_id);
    SET unallocated = income - allocated;

    IF param_amount > unallocated THEN RETURN FALSE;
    ELSE RETURN TRUE;
    END IF;
END //

CREATE FUNCTION get_total_amount_spent
(
    param_category_id BIGINT UNSIGNED,
    param_year YEAR,
    param_month TINYINT
)
RETURNS DECIMAL(10, 2)
NOT DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE total_amount DECIMAL(10, 2);

    SELECT COALESCE(SUM(`amount`), 0)
    INTO total_amount
    FROM `transaction`
    WHERE `category_id` = param_category_id
    AND YEAR(`date`) = param_year
    AND MONTH(`date`) = param_month;
    
    RETURN total_amount;
END //

DELIMITER ;