import express from 'express';
import { categoryController } from '../../controllers/v1/index.js';

const router = express.Router();

router.get('/', categoryController.getCategories);

router.get('/:id', categoryController.getCategory);

router.post('/', categoryController.createCategory);

router.patch('/:id', categoryController.updateCategory);

router.delete('/:id', categoryController.deleteCategory);

export default router;
