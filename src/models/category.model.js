import pool from '../db/pool.js';

class Category {
    constructor(
        id,
        type,
        name,
        icon,
        isRecurringIncome,
        incomePayor,
        amountToReceive,
        incomeDestinationAccountId,
        incomeDestinationAccountType,
        incomeDestinationAccountName,
        incomeDestinationAccountIcon,
        incomeStartDate,
        incomeEndDate,
        incomeInterval,
        budgetAmount,
        budgetSourceAccountId,
        budgetSourceAccountType,
        budgetSourceAccountName,
        budgetSourceAccountIcon,
        isRolledOver,
        rolloverAmount,
        isRecurringExpense,
        expensePayee,
        amountToPay,
        expenseStartDate,
        expenseEndDate,
        expenseInterval,
        goalTargetAmount,
        goalTargetDate,
        loanedAmount,
        loanDestinationAccountId,
        loanDestinationAccountType,
        loanDestinationAccountName,
        loanDestinationAccountIcon,
        loanDueDate,
        lentAmount,
        lendingSourceAccountId,
        lendingSourceAccountType,
        lendingSourceAccountName,
        lendingSourceAccountIcon,
        lendingDueDate,
        userId,
        createdAt,
        modifiedAt,
        deletedAt
    ) {
        this.id = id,
        this.type = type,
        this.name = name,
        this.icon = icon,
        this.isRecurringIncome = isRecurringIncome,
        this.incomePayor = incomePayor,
        this.amountToReceive = amountToReceive,
        this.incomeDestinationAccountId = incomeDestinationAccountId,
        this.incomeDestinationAccountType = incomeDestinationAccountType,
        this.incomeDestinationAccountName = incomeDestinationAccountName,
        this.incomeDestinationAccountIcon = incomeDestinationAccountIcon,
        this.incomeStartDate = incomeStartDate,
        this.incomeEndDate = incomeEndDate,
        this.incomeInterval = incomeInterval,
        this.budgetAmount = budgetAmount,
        this.budgetSourceAccountId = budgetSourceAccountId,
        this.budgetSourceAccountType = budgetSourceAccountType,
        this.budgetSourceAccountName = budgetSourceAccountName,
        this.budgetSourceAccountIcon = budgetSourceAccountIcon,
        this.isRolledOver = isRolledOver,
        this.rolloverAmount = rolloverAmount,
        this.isRecurringExpense = isRecurringExpense,
        this.expensePayee = expensePayee,
        this.amountToPay = amountToPay,
        this.expenseStartDate = expenseStartDate,
        this.expenseEndDate = expenseEndDate,
        this.expenseInterval = expenseInterval,
        this.goalTargetAmount = goalTargetAmount,
        this.goalTargetDate = goalTargetDate,
        this.loanedAmount = loanedAmount,
        this.loanDestinationAccountId = loanDestinationAccountId,
        this.loanDestinationAccountType = loanDestinationAccountType,
        this.loanDestinationAccountName = loanDestinationAccountName,
        this.loanDestinationAccountIcon = loanDestinationAccountIcon,
        this.loanDueDate = loanDueDate,
        this.lentAmount = lentAmount,
        this.lendingSourceAccountId = lendingSourceAccountId,
        this.lendingSourceAccountType = lendingSourceAccountType,
        this.lendingSourceAccountName = lendingSourceAccountName,
        this.lendingSourceAccountIcon = lendingSourceAccountIcon,
        this.lendingDueDate = lendingDueDate,
        this.userId = userId,
        this.createdAt = createdAt,
        this.modifiedAt = modifiedAt,
        this.deletedAt = deletedAt
    }

    static async findAll(userId) {
        const connection = await pool.getConnection();
        try {
            const [rows, fields] = await connection.execute(
                'SELECT * FROM categories WHERE user_public_id = ?',
                [userId]
            );
            const categoryCollection = [];
            for (let i = 0; i < rows.length; i++) {
                const category = new Category(
                    rows[i].category_public_id,
                    rows[i].category_type,
                    rows[i].category_name,
                    rows[i].category_icon,
                    rows[i].is_recurring_income,
                    rows[i].income_payor,
                    rows[i].amount_to_receive,
                    rows[i].income_destination_account_public_id,
                    rows[i].income_destination_account_type,
                    rows[i].income_destination_account_name,
                    rows[i].income_destination_account_icon,
                    rows[i].income_start_date,
                    rows[i].income_end_date,
                    rows[i].income_interval,
                    rows[i].budget_amount,
                    rows[i].budget_source_account_public_id,
                    rows[i].budget_source_account_type,
                    rows[i].budget_source_account_name,
                    rows[i].budget_source_account_icon,
                    rows[i].is_rolled_over,
                    rows[i].rollover_amount,
                    rows[i].is_recurring_expense,
                    rows[i].expense_payee,
                    rows[i].amount_to_pay,
                    rows[i].expense_start_date,
                    rows[i].expense_end_date,
                    rows[i].expense_interval,
                    rows[i].goal_target_amount,
                    rows[i].goal_target_date,
                    rows[i].loaned_amount,
                    rows[i].loan_destination_account_public_id,
                    rows[i].loan_destination_account_type,
                    rows[i].loan_destination_account_name,
                    rows[i].loan_destination_account_icon,
                    rows[i].loan_due_date,
                    rows[i].lent_amount,
                    rows[i].lending_source_account_public_id,
                    rows[i].lending_source_account_type,
                    rows[i].lending_source_account_name,
                    rows[i].lending_source_account_icon,
                    rows[i].lending_due_date,
                    rows[i].user_public_id,
                    rows[i].created_at,
                    rows[i].modified_at,
                    rows[i].deleted_at
                );
                categoryCollection.push(category);
            }
            return categoryCollection;
        } catch (error) {
            throw error;
        } finally {
            connection.release();
        }
    }

    static async findById(id) {
        const connection = await pool.getConnection();
        try {
            const [rows, fields] = await connection.execute(
                'SELECT * FROM categories WHERE category_public_id = ? LIMIT 1',
                [id]
            );
            if (rows.length === 0) {
                return null;
            }
            return new Category(
                rows[0].category_public_id,
                rows[0].category_type,
                rows[0].category_name,
                rows[0].category_icon,
                rows[0].is_recurring_income,
                rows[0].income_payor,
                rows[0].amount_to_receive,
                rows[0].income_destination_account_public_id,
                rows[0].income_destination_account_type,
                rows[0].income_destination_account_name,
                rows[0].income_destination_account_icon,
                rows[0].income_start_date,
                rows[0].income_end_date,
                rows[0].income_interval,
                rows[0].budget_amount,
                rows[0].budget_source_account_public_id,
                rows[0].budget_source_account_type,
                rows[0].budget_source_account_name,
                rows[0].budget_source_account_icon,
                rows[0].is_rolled_over,
                rows[0].rollover_amount,
                rows[0].is_recurring_expense,
                rows[0].expense_payee,
                rows[0].amount_to_pay,
                rows[0].expense_start_date,
                rows[0].expense_end_date,
                rows[0].expense_interval,
                rows[0].goal_target_amount,
                rows[0].goal_target_date,
                rows[0].loaned_amount,
                rows[0].loan_destination_account_public_id,
                rows[0].loan_destination_account_type,
                rows[0].loan_destination_account_name,
                rows[0].loan_destination_account_icon,
                rows[0].loan_due_date,
                rows[0].lent_amount,
                rows[0].lending_source_account_public_id,
                rows[0].lending_source_account_type,
                rows[0].lending_source_account_name,
                rows[0].lending_source_account_icon,
                rows[0].lending_due_date,
                rows[0].user_public_id,
                rows[0].created_at,
                rows[0].modified_at,
                rows[0].deleted_at
            );
        } catch (error) {
            throw error;
        } finally {
            connection.release();
        }
    }

    static async create(category) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL create_category (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    category.id,
                    category.type,
                    category.name,
                    category.icon,
                    category.isRecurringIncome,
                    category.incomePayor,
                    category.amountToReceive,
                    category.incomeDestinationAccountId,
                    category.incomeStartDate,
                    category.incomeEndDate,
                    category.incomeInterval,
                    category.budgetAmount,
                    category.budgetSourceAccountId,
                    category.isRolledOver,
                    category.rolloverAmount,
                    category.isRecurringExpense,
                    category.expensePayee,
                    category.amountToPay,
                    category.expenseStartDate,
                    category.expenseEndDate,
                    category.expenseInterval,
                    category.goalTargetAmount,
                    category.goalTargetDate,
                    category.loanedAmount,
                    category.loanDestinationAccountId,
                    category.loanDueDate,
                    category.lentAmount,
                    category.lendingSourceAccountId,
                    category.lendingDueDate,
                    category.userId
                ]
            );
            await connection.commit();
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async update(category) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL update_category (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    category.id,
                    category.type,
                    category.name,
                    category.icon,
                    category.isRecurringIncome,
                    category.incomePayor,
                    category.amountToReceive,
                    category.incomeDestinationAccountId,
                    category.incomeStartDate,
                    category.incomeEndDate,
                    category.incomeInterval,
                    category.budgetAmount,
                    category.budgetSourceAccountId,
                    category.isRolledOver,
                    category.rolloverAmount,
                    category.isRecurringExpense,
                    category.expensePayee,
                    category.amountToPay,
                    category.expenseStartDate,
                    category.expenseEndDate,
                    category.expenseInterval,
                    category.goalTargetAmount,
                    category.goalTargetDate,
                    category.loanedAmount,
                    category.loanDestinationAccountId,
                    category.loanDueDate,
                    category.lentAmount,
                    category.lendingSourceAccountId,
                    category.lendingDueDate
                ]
            );
            await connection.commit();
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async delete(id) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL delete_category (?)',
                [id]
            );
            await connection.commit();
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }
}

export default Category;