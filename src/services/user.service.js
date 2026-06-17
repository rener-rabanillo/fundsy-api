import { generateUuid, hashPassword } from '../utils/crypto.handler.js';
import User from '../models/user.model.js';

const getUser = async (id) => {
    try {
        const user = await User.findById(id);
        if (!user) {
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

const createUser = async (data) => {
    try {
        const id = generateUuid();
        const hashedPassword = await hashPassword(data.password);
        await User.create({
            id: id,
            name: data.name,
            email: data.email,
            password: hashedPassword
        });
        return await getUser(id);
    } catch (error) {
        throw error;
    }
}

const updateUserName = async (data) => {
    try {
        await User.updateName(data);
        const user = await getUser(data.id);
        return user.name;
    } catch (error) {
        throw error;
    }
}

const updateUserEmail = async (data) => {
    try {
        await User.updateEmail(data);
        const user = await getUser(data.id);
        return user.email;
    } catch (error) {
        throw error;
    }
}

const updateUserPassword = async (data) => {
    try {
        const hashedPassword = await hashPassword(data.password);
        await User.updatePassword({
            id: data.id,
            password: hashedPassword
        });
    } catch (error) {
        throw error;
    }
}

const updateUserProfilePicture = async (data) => {
    try {
        await User.updateProfilePicture(data);
        const user = await getUser(data.id);
        return user.profilePictureUrl;
    } catch (error) {
        throw error;
    }
}

const deleteUser = async (id) => {
    try {
        await User.delete(id);
    } catch (error) {
        throw error;
    }
}

export { getUser, createUser, updateUserName, updateUserEmail, updateUserPassword, updateUserProfilePicture, deleteUser };