import { Router } from 'express';
import healthRoutes from './health.routes.js';
import sampleRoutes from './sample.routes.js';
import workerRoutes from './worker.routes.js';
import orderRoutes from './order.routes.js';
import authRoutes from './auth.routes.js';
import stockRoutes from './stock.routes.js';
import userRoutes from './user.routes.js';
import quotationRoutes from './quotation.routes.js';
import backupRoutes from './backup.routes.js';
import truckAccountRoutes from './truckAccount.routes.js';
import vyapariRoutes from './vyapari.routes.js';
import rojmedRoutes from './rojmed.routes.js';
import upiRojmedRoutes from './upiRojmed.routes.js';
import deleteRequestRoutes from './deleteRequest.routes.js';
import noteRoutes from './note.routes.js';

const router = Router();

// Mount domain routes under central router
router.use('/', healthRoutes);
router.use('/', sampleRoutes);
router.use('/', workerRoutes);
router.use('/', orderRoutes);
router.use('/', authRoutes);
router.use('/', stockRoutes);
router.use('/', userRoutes);
router.use('/', quotationRoutes);
router.use('/', backupRoutes);
router.use('/', truckAccountRoutes);
router.use('/', vyapariRoutes);
router.use('/', rojmedRoutes);
router.use('/', upiRojmedRoutes);
router.use('/', deleteRequestRoutes);
router.use('/', noteRoutes);

export default router;

