import express from 'express';
import { syncController } from '../../controllers/v1/index.js';
import { recordSyncAccess } from '../../middlewares/access.middleware.js';

const router = express.Router();

// Up to 100 operations with full records: more than the default 100 KB body limit. app.js mounts this router
// before the global JSON parser so this limit applies.
router.post('/push', recordSyncAccess, express.json({ limit: '1mb' }), syncController.push);

router.get('/changes', recordSyncAccess, syncController.pull);

export default router;
