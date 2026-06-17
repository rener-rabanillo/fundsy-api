import { generateUuid } from '../utils/crypto.handler.js';
import Category from '../models/category.model.js';

const getCategories = async (userId) => {
    try {
        return await Category.findAll(userId);
    } catch (error) {
        throw error;
    }
}

const getCategory = async (id) => {
    try {
        return await Category.findById(id);
    } catch (error) {
        throw error;
    }
}

const createCategory = async (data) => {
    try {
        const id = generateUuid();
        data.id = id;
        await Category.create(data);
        return await Category.findById(id);
    } catch (error) {
        throw error;
    }
}

const updateCategory = async (data) => {
    try {
        await Category.update(data);
        return await Category.findById(data.id);
    } catch (error) {
        throw error;
    }
}

const deleteCategory = async (id) => {
    try {
        await Category.delete(id);
    } catch (error) {
        throw error;
    }
}

export { getCategories, getCategory, createCategory, updateCategory, deleteCategory };