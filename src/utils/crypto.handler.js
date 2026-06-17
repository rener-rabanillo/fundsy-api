import bcrypt from 'bcrypt';
import { v7 } from 'uuid';

const generateUuid = () => {
    return v7();
}

const hashPassword = async (password) => {
    return await bcrypt.hash(password, 10);
}

const comparePassword = async (password, hashedPassword) => {
    return await bcrypt.compare(password, hashedPassword);
}

export { generateUuid, hashPassword, comparePassword };