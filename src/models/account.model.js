import pool from '../db/pool.js';

class Account {
    constructor(
        id,
        type,
        name,
        icon,
        isOffBudget,
        cashCurrentBalance,
        ewalletCurrentBalance,
        ewalletLimit,
        debitCurrentBalance,
        debitInterestRate,
        debitInterestInterval,
        creditOutstandingBalance,
        creditStatementBalance,
        creditLimit,
        creditStatementDay,
        creditPaymentDay,
        userId,
        createdAt,
        modifiedAt,
        deletedAt
    ) {
        this.id = id,
        this.type = type,
        this.name = name,
        this.icon = icon,
        this.isOffBudget = isOffBudget,
        this.cashCurrentBalance = cashCurrentBalance,
        this.ewalletCurrentBalance = ewalletCurrentBalance,
        this.ewalletLimit = ewalletLimit,
        this.debitCurrentBalance = debitCurrentBalance,
        this.debitInterestRate = debitInterestRate,
        this.debitInterestInterval = debitInterestInterval,
        this.creditOutstandingBalance = creditOutstandingBalance,
        this.creditStatementBalance = creditStatementBalance,
        this.creditLimit = creditLimit,
        this.creditStatementDay = creditStatementDay,
        this.creditPaymentDay = creditPaymentDay,
        this.userId = userId,
        this.createdAt = createdAt,
        this.modifiedAt = modifiedAt,
        this.deletedAt = deletedAt
    }

    static async findAll(userId) {
        const connection = await pool.getConnection();
        try {
            const [rows, fields] = await connection.execute(
                'SELECT * FROM accounts WHERE user_public_id = ?',
                [userId]
            );
            const accountCollection = [];
            for (let i = 0; i < rows.length; i++) {
                const account = new Account(
                    rows[i].account_public_id,
                    rows[i].account_type,
                    rows[i].account_name,
                    rows[i].account_icon,
                    rows[i].is_off_budget,
                    rows[i].cash_current_balance,
                    rows[i].ewallet_current_balance,
                    rows[i].ewallet_limit,
                    rows[i].debit_current_balance,
                    rows[i].debit_interest_rate,
                    rows[i].debit_interest_interval,
                    rows[i].credit_outstanding_balance,
                    rows[i].credit_statement_balance,
                    rows[i].credit_limit,
                    rows[i].credit_statement_day,
                    rows[i].credit_payment_day,
                    rows[i].user_public_id,
                    rows[i].created_at,
                    rows[i].modified_at,
                    rows[i].deleted_at
                );
                accountCollection.push(account);
            }
            return accountCollection;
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
                'SELECT * FROM accounts WHERE account_public_id = ? LIMIT 1',
                [id]
            );
            if (rows.length === 0) {
                return null;
            }
            return new Account(
                rows[0].account_public_id,
                rows[0].account_type,
                rows[0].account_name,
                rows[0].account_icon,
                rows[0].is_off_budget,
                rows[0].cash_current_balance,
                rows[0].ewallet_current_balance,
                rows[0].ewallet_limit,
                rows[0].debit_current_balance,
                rows[0].debit_interest_rate,
                rows[0].debit_interest_interval,
                rows[0].credit_outstanding_balance,
                rows[0].credit_statement_balance,
                rows[0].credit_limit,
                rows[0].credit_statement_day,
                rows[0].credit_payment_day,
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

    static async create(account) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL create_account (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    account.id,
                    account.type,
                    account.name,
                    account.icon,
                    account.isOffBudget,
                    account.cashCurrentBalance,
                    account.ewalletCurrentBalance,
                    account.ewalletLimit,
                    account.debitCurrentBalance,
                    account.debitInterestRate,
                    account.debitInterestInterval,
                    account.creditOutstandingBalance,
                    account.creditStatementBalance,
                    account.creditLimit,
                    account.creditStatementDay,
                    account.creditPaymentDay,
                    account.userId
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

    static async update(account) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL update_account (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    account.id,
                    account.type,
                    account.name,
                    account.icon,
                    account.isOffBudget,
                    account.cashCurrentBalance,
                    account.ewalletCurrentBalance,
                    account.ewalletLimit,
                    account.debitCurrentBalance,
                    account.debitInterestRate,
                    account.debitInterestInterval,
                    account.creditOutstandingBalance,
                    account.creditStatementBalance,
                    account.creditLimit,
                    account.creditStatementDay,
                    account.creditPaymentDay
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
                'CALL delete_account (?)',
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

export default Account;