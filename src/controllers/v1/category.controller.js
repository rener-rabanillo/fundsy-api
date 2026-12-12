import * as categoryService from '../../services/category.service.js';
import { sendSuccess } from '../../utils/response.handler.js';

const getCategories = async (req, res) => {
	sendSuccess(res, 200, { data: { categories: await categoryService.list(req.user.id) } });
};

const getCategory = async (req, res) => {
	sendSuccess(res, 200, { data: { category: await categoryService.get(req.user.id, req.params.id) } });
};

const createCategory = async (req, res) => {
	const category = await categoryService.create(req.user.id, req.body ?? {});
	sendSuccess(res, 201, { message: 'Category was successfully created.', data: { category } });
};

const updateCategory = async (req, res) => {
	const category = await categoryService.update(req.user.id, req.params.id, req.body ?? {});
	sendSuccess(res, 200, { message: 'Category was successfully updated.', data: { category } });
};

const deleteCategory = async (req, res) => {
	await categoryService.remove(req.user.id, req.params.id, req.query.version);
	sendSuccess(res, 200, { message: 'Category was successfully deleted.' });
};

export { getCategories, getCategory, createCategory, updateCategory, deleteCategory };
