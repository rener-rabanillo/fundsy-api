import pool from '../db/pool.js';

class Transaction {
    constructor(
        id,
        type,
        date,
        amount,
        categoryId,
        categoryType,
        categoryName,
        categoryIcon,
        notes,
        inflowPayor,
        inflowDestinationAccountId,
        inflowDestinationAccountType,
        inflowDestinationAccountName,
        inflowDestinationAccountIcon,
        outflowPayee,
        outflowSourceAccountId,
        outflowSourceAccountType,
        outflowSourceAccountName,
        outflowSourceAccountIcon,
        transferSourceAccountId,
        transferSourceAccountType,
        transferSourceAccountName,
        transferSourceAccountIcon,
        transferDestinationAccountId,
        transferDestinationAccountType,
        transferDestinationAccountName,
        transferDestinationAccountIcon,
        userId,
        createdAt,
        modifiedAt,
        deletedAt
    ) {
        this.id = id,
        this.type = type,
        this.date = date,
        this.amount = amount,
        this.categoryId = categoryId,
        this.categoryType = categoryType,
        this.categoryName = categoryName,
        this.categoryIcon = categoryIcon,
        this.notes = notes,
        this.inflowPayor = inflowPayor,
        this.inflowDestinationAccountId = inflowDestinationAccountId,
        this.inflowDestinationAccountType = inflowDestinationAccountType,
        this.inflowDestinationAccountName = inflowDestinationAccountName,
        this.inflowDestinationAccountIcon = inflowDestinationAccountIcon,
        this.outflowPayee = outflowPayee,
        this.outflowSourceAccountId = outflowSourceAccountId,
        this.outflowSourceAccountType = outflowSourceAccountType,
        this.outflowSourceAccountName = outflowSourceAccountName,
        this.outflowSourceAccountIcon = outflowSourceAccountIcon,
        this.transferSourceAccountId = transferSourceAccountId,
        this.transferSourceAccountType = transferSourceAccountType,
        this.transferSourceAccountName = transferSourceAccountName,
        this.transferSourceAccountIcon = transferSourceAccountIcon,
        this.transferDestinationAccountId = transferDestinationAccountId,
        this.transferDestinationAccountType = transferDestinationAccountType,
        this.transferDestinationAccountName = transferDestinationAccountName,
        this.transferDestinationAccountIcon = transferDestinationAccountIcon,
        this.userId = userId,
        this.createdAt = createdAt,
        this.modifiedAt = modifiedAt,
        this.deletedAt = deletedAt
    }

    static async findAll(userId) {
        const connection = await pool.getConnection();
        try {
            const [rows, fields] = await connection.execute(
                'SELECT * FROM transactions WHERE user_public_id = ?',
                [userId]
            );
            const transactionCollection = [];
            for (let i = 0; i < rows.length; i++) {
                const transaction = new Transaction(
                    rows[i].transaction_public_id,
                    rows[i].transaction_type,
                    rows[i].transaction_date,
                    rows[i].transaction_amount,
                    rows[i].category_public_id,
                    rows[i].category_type,
                    rows[i].category_name,
                    rows[i].category_icon,
                    rows[i].transaction_notes,
                    rows[i].inflow_payor,
                    rows[i].inflow_destination_account_public_id,
                    rows[i].inflow_destination_account_type,
                    rows[i].inflow_destination_account_name,
                    rows[i].inflow_destination_account_icon,
                    rows[i].outflow_payee,
                    rows[i].outflow_source_account_public_id,
                    rows[i].outflow_source_account_type,
                    rows[i].outflow_source_account_name,
                    rows[i].outflow_source_account_icon,
                    rows[i].transfer_source_account_public_id,
                    rows[i].transfer_source_account_type,
                    rows[i].transfer_source_account_name,
                    rows[i].transfer_source_account_icon,
                    rows[i].transfer_destination_account_public_id,
                    rows[i].transfer_destination_account_type,
                    rows[i].transfer_destination_account_name,
                    rows[i].transfer_destination_account_icon,
                    rows[i].user_public_id,
                    rows[i].created_at,
                    rows[i].modified_at,
                    rows[i].deleted_at
                );
                transactionCollection.push(transaction);
            }
            return transactionCollection;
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
                'SELECT * FROM transactions WHERE transaction_public_id = ? LIMIT 1',
                [id]
            );
            if (rows.length === 0) {
                return null;
            }
            return new Transaction(
                rows[0].transaction_public_id,
                rows[0].transaction_type,
                rows[0].transaction_date,
                rows[0].transaction_amount,
                rows[0].category_public_id,
                rows[0].category_type,
                rows[0].category_name,
                rows[0].category_icon,
                rows[0].transaction_notes,
                rows[0].inflow_payor,
                rows[0].inflow_destination_account_public_id,
                rows[0].inflow_destination_account_type,
                rows[0].inflow_destination_account_name,
                rows[0].inflow_destination_account_icon,
                rows[0].outflow_payee,
                rows[0].outflow_source_account_public_id,
                rows[0].outflow_source_account_type,
                rows[0].outflow_source_account_name,
                rows[0].outflow_source_account_icon,
                rows[0].transfer_source_account_public_id,
                rows[0].transfer_source_account_type,
                rows[0].transfer_source_account_name,
                rows[0].transfer_source_account_icon,
                rows[0].transfer_destination_account_public_id,
                rows[0].transfer_destination_account_type,
                rows[0].transfer_destination_account_name,
                rows[0].transfer_destination_account_icon,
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

    static async create(transaction) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL create_transaction (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    transaction.id,
                    transaction.type,
                    transaction.date,
                    transaction.amount,
                    transaction.categoryId,
                    transaction.notes,
                    transaction.inflowPayor,
                    transaction.inflowDestinationAccountId,
                    transaction.outflowPayee,
                    transaction.outflowSourceAccountId,
                    transaction.transferSourceAccountId,
                    transaction.transferDestinationAccountId,
                    transaction.userId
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

    static async update(transaction) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL update_transaction (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    transaction.id,
                    transaction.type,
                    transaction.date,
                    transaction.amount,
                    transaction.categoryId,
                    transaction.notes,
                    transaction.inflowPayor,
                    transaction.inflowDestinationAccountId,
                    transaction.outflowPayee,
                    transaction.outflowSourceAccountId,
                    transaction.transferSourceAccountId,
                    transaction.transferDestinationAccountId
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
                'CALL delete_transaction (?)',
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

export default Transaction;