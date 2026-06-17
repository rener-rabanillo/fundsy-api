import pool from '../db/pool.js';

class User {
    constructor(
        id,
        name,
        email,
        password,
        profilePictureUrl,
        createdAt,
        modifiedAt
    ) {
        this.id = id;
        this.name = name;
        this.email = email;
        this.password = password;
        this.profilePictureUrl = profilePictureUrl;
        this.createdAt = createdAt;
        this.modifiedAt = modifiedAt;
    }

    static async findById(id) {
        const connection = await pool.getConnection();
        try {
            const [rows, fields] = await connection.execute(
                'SELECT * FROM users WHERE public_id = ? LIMIT 1',
                [id]
            );
            if (rows.length === 0) {
                return null;
            }
            return new User(
                rows[0].public_id,
                rows[0].name,
                rows[0].email,
                rows[0].password,
                rows[0].profile_picture_url,
                rows[0].created_at,
                rows[0].modified_at
            );
        } catch (error) {
            throw error;
        } finally {
            connection.release();
        }
    }

    static async findByEmail(email) {
        const connection = await pool.getConnection();
        try {
            const [rows, fields] = await connection.execute(
                'SELECT * FROM users WHERE `email` = ? LIMIT 1',
                [email]
            );
            if (rows.length === 0) {
                return null;
            }
            return new User(
                rows[0].public_id,
                rows[0].name,
                rows[0].email,
                rows[0].password,
                rows[0].profile_picture_url,
                rows[0].created_at,
                rows[0].modified_at
            );
        } catch (error) {
            throw error;
        } finally {
            connection.release();
        }
    }

    static async create(user) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL create_user (?, ?, ?, ?)',
                [
                    user.id,
                    user.name,
                    user.email, 
                    user.password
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

    static async updateName(user) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL update_user_name (?, ?)',
                [
                    user.id,
                    user.name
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

    static async updateEmail(user) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL update_user_email (?, ?)',
                [
                    user.id,
                    user.email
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

    static async updatePassword(user) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL update_user_password (?, ?)',
                [
                    user.id,
                    user.password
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

    static async updateProfilePicture(user) {
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                'CALL update_user_profile_picture (?, ?)',
                [
                    user.id,
                    user.profilePictureUrl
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
                'CALL delete_user (?)',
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

export default User;