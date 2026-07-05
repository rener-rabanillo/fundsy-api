import * as inputHandler from '../../utils/input.handler.js';
import { checkDuplicateEmail } from '../../services/form.service.js';
import * as userService from '../../services/user.service.js';

const getUser = async (req, res) => {
    const { id } = req.user;
    try {
        const user = await userService.getUser(id);
        if (!user) {
            return res.status(404).json({ message: 'User not found.'});
        }
        res.status(200).json(user);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const updateUserName = async (req, res) => {
    const { id } = req.user;
    const { name } = req.body;
    try {
        const isValid = inputHandler.checkTextLength(name);
        if (!isValid) {
            return res.status(400).json({ message: 'Invalid format.' });
        }
        const updatedName = await userService.updateUserName({
            id: id,
            name: name
        });
        res.status(200).json({
            message: 'Name was successfully updated.',
            data: updatedName
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const updateUserEmail = async (req, res) => {
    const { id } = req.user;
    const { email } = req.body;
    try {
        const isValid = inputHandler.checkEmail(email);
        if (!isValid) {
            return res.status(400).json({ message: 'Invalid format.' });
        }
        const isFound = await checkDuplicateEmail(email);
        if (isFound) {
            return res.status(409).json({ message: 'Email already exists.' });
        }
        const updatedEmail = await userService.updateUserEmail({
            id: id,
            email: email
        });
        res.status(200).json({
            message: 'Email was successfully updated.',
            data: updatedEmail
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const updateUserPassword = async (req, res) => {
    const { id } = req.user;
    const { password } = req.body;
    try {
        const isValid = inputHandler.checkPassword(password);
        if (!isValid) {
            return res.status(400).json({ message: 'Invalid format.' });
        }
        await userService.updateUserPassword({
            id: id,
            password: password
        });
        res.status(200).json({ message: 'Password was successfully updated.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const updateUserProfilePicture = async (req, res) => {
    const { id } = req.user;
    const { profilePictureUrl } = req.body;
    try {
        const user = await userService.getUser(id);
        if (!user) {
            return res.status(404).json({ message: 'User not found.'});
        }
        const updatedProfilePictureUrl = await userService.updateUserProfilePicture({
            id: id,
            profilePictureUrl: profilePictureUrl
        });
        res.status(200).json({
            message: 'Profile picture was successfully updated.',
            data: updatedProfilePictureUrl
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const deleteUser = async (req, res) => {
    const { id } = req.user;
    try {
        const user = await userService.getUser(id);
        if (!user) {
            return res.status(404).json({ message: 'User not found.'});
        }
        await userService.deleteUser(id);
        res.status(200).json({ message: 'user was successfully deleted.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

export { getUser, updateUserName, updateUserEmail, updateUserPassword, updateUserProfilePicture, deleteUser };