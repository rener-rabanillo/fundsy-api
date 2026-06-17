import { checkTextLength, checkEmail, checkPassword } from '../utils/input.handler.js';
import User from '../models/user.model.js';

const checkLoginInfo = (email, password) => {
    return (
        checkEmail(email) &&
        checkPassword(password)
    );
}

const checkSignupInfo = (name, email, password, confirmPassword) => {
    return (
        checkTextLength(name) &&
        checkEmail(email) &&
        checkPassword(password) &&
        password === confirmPassword
    );
}

const checkDuplicateEmail = async (email) => {
    try {
        const user = await User.findByEmail(email);
        if (!user) {
            return false;
        }
        return true;
    } catch (error) {
        throw error;
    }
}

export { checkLoginInfo, checkSignupInfo, checkDuplicateEmail };