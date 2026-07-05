import * as categoryService from '../../services/category.service.js';

const getCategories = async (req, res) => {
    const userId = req.user.id;
    try {
        const categories = await categoryService.getCategories(userId);
        res.status(200).json(categories);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const getCategory = async (req, res) => {
    const userId = req.user.id;
    const { id } = req.params;
    try {
        const category = await categoryService.getCategory(id);
        if (!category) {
            return res.status(404).json({ message: 'Resource not found.'});
        }
        if (category.userId !== userId) {
            return res.status(403).json({ message: 'You do not have permission to access this resource.'});
        }
        res.status(200).json(category);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const createCategory = async (req, res) => {
    const userId = req.user.id;
    const data = req.body;
    data.userId = userId;
    try {
        const newCategory = await categoryService.createCategory(data);
        res.status(201).json({
            message: 'Category was successfully created.',
            data: newCategory
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const updateCategory = async (req, res) => {
    const userId = req.user.id;
    const { id } = req.params;
    const data = req.body;
    data.id = id;
    try {
        const category = await categoryService.getCategory(data.id);
        if (!category) {
            return res.status(404).json({ message: 'Resource not found.'});
        }
        if (category.userId !== userId) {
            return res.status(403).json({ message: 'You do not have permission to access this resource.'});
        }
        const updatedCategory = await categoryService.updateCategory(data);
        res.status(200).json({
            message: 'Category was successfully updated.',
            data: updatedCategory
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

const deleteCategory = async (req, res) => {
    const userId = req.user.id;
    const { id } = req.params;
    try {
        const category = await categoryService.getCategory(id);
        if (!category) {
            return res.status(404).json({ message: 'Resource not found.'});
        }
        if (category.userId !== userId) {
            return res.status(403).json({ message: 'You do not have permission to access this resource.'});
        }
        await categoryService.deleteCategory(id);
        res.status(200).json({ message: 'Category was successfully deleted.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'An error occurred in the server.' });
    }
}

export { getCategories, getCategory, createCategory, updateCategory, deleteCategory };