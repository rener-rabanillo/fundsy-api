import jwt from 'jsonwebtoken';
import { checkSignupInfo, checkLoginInfo, checkDuplicateEmail } from '../../services/form.service.js';
import * as userService from '../../services/user.service.js';
import * as authService from '../../services/auth.service.js';

const signUp = async (req, res) => {
    const user = req.body;
    try {
        const isValid = checkSignupInfo(
            user.name,
            user.email,
            user.password,
            user.confirmPassword
        );
        if (!isValid) {
            return res.status(400).json({ message: 'Invalid format.' });
        }
        const isFound = await checkDuplicateEmail(user.email);
        if (isFound) {
            return res.status(409).json({ message: 'Email already exists.' });
        }
        const newUser = await userService.createUser(user);
        const tokens = authService.authorize(newUser.id);
        res.status(201).json({
            message: 'User was successfully registered.',
            data: newUser,
            tokens: tokens
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const logIn = async (req, res) => {
    const { email, password } = req.body;
    try {
        const isValid = checkLoginInfo(email, password);
        if (!isValid) {
            return res.status(400).json({ message: 'Invalid format.' });
        }
        const user = await authService.authenticate(email, password);
        if (!user) {
            return res.status(401).json({ message: 'Invalid email or password.' });
        }
        const tokens = authService.authorize(user.id);
        res.status(200).json({
            message: 'User was successfully logged in.',
            data: user,
            tokens: tokens
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const refresh = async (req, res) => {
    const authHeader = req.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Invalid or missing token.' });
    }
    const token = authHeader.split(' ')[1];
    try {
        const payload = jwt.verify(token, process.env.JWT_REFRESH_KEY);
        const newTokens = authService.authorize(payload.id);
        res.status(201).json({
            message: 'Tokens were successfully generated.',
            tokens: newTokens
        });
    } catch (error) {
        console.error(error);
        if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
            return res.status(401).json({ message: error.message });
        }
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

export { signUp, logIn, refresh };