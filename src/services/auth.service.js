import jwt from 'jsonwebtoken';
import { comparePassword } from '../utils/crypto.handler.js';
import User from '../models/user.model.js';

const authenticate = async (email, password) => {
    try {
        const user = await User.findByEmail(email);
        if (!user) {
            return null;
        }
        const isMatch = await comparePassword(password, user.password);
        if (!isMatch) {
            return null;
        }
        return {
            id: user.id,
            name: user.name,
            email: user.email,
            profilePictureUrl: user.profilePictureUrl,
            createdAt: user.createdAt
        };
    } catch (error) {
        throw error;
    }
}

const authorize = (userId) => {
    const accessToken = jwt.sign(
        { id: userId }, 
        process.env.JWT_ACCESS_KEY, 
        { expiresIn: '15m' }
    );
    const refreshToken = jwt.sign(
        { id: userId }, 
        process.env.JWT_REFRESH_KEY, 
        { expiresIn: '7d' }
    );
    return {
        accessToken: accessToken,
        refreshToken: refreshToken
    };
}

export { authenticate, authorize };