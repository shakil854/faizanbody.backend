import { Router } from 'express';
import {
  getOrders,
  getOrderById,
  createOrder,
  updateOrder,
  toggleTaskDone,
  updateOrderWorkerDates,
  deleteOrder,
  uploadPhotos,
  deletePhoto,
  deleteAllPhotos,
  streamPhoto,
  getOrderBadgeSettings,
  updateOrderBadgeSettings,
  getOrderDropdownOptions,
  updateOrderDropdownOptions,
  getOrderWorkerOptions,
} from '../controllers/order.controller.js';
import { verifyToken, requirePermission, requireAnyPermission } from '../middlewares/auth.middleware.js';
import { uploadOrderPhotos } from '../middlewares/upload.middleware.js';

const router = Router();

// Stream photo directly (accessible for displaying images)
router.get('/orders/photos/stream', streamPhoto);

// Order Badge & Alert Color Threshold Settings (synced to backend)
router.route('/orders/badge-settings')
  .get(verifyToken, getOrderBadgeSettings)
  .put(verifyToken, requirePermission('orders:edit'), updateOrderBadgeSettings);

// Order Custom Dropdown Options (synced to backend)
router.route('/orders/dropdown-options')
  .get(verifyToken, getOrderDropdownOptions)
  .put(verifyToken, requireAnyPermission('orders:edit', 'orders:create'), updateOrderDropdownOptions);

// Worker name options for Order section dropdowns (accessible without workers:view)
router.get(
  '/orders/worker-options',
  verifyToken,
  requireAnyPermission('orders:view', 'orders:create', 'orders:edit', 'orders:worker_dates', 'workers:view'),
  getOrderWorkerOptions
);

// CRUD Operations: Available to users with corresponding permissions
router.route('/orders')
  .get(verifyToken, requirePermission('orders:view'), getOrders)
  .post(verifyToken, requirePermission('orders:create'), createOrder);

router.route('/orders/:id')
  .get(verifyToken, requirePermission('orders:view'), getOrderById)
  .put(verifyToken, requirePermission('orders:edit'), updateOrder)
  .delete(verifyToken, requirePermission('orders:delete'), deleteOrder);

// Quick toggle task checkbox (permission: orders:tasks or orders:edit)
router.route('/orders/:id/toggle-task')
  .patch(verifyToken, requirePermission('orders:tasks'), toggleTaskDone);

// Quick update Worker / Dates (3 boxes) (permission: orders:worker_dates or orders:edit)
router.route('/orders/:id/worker-dates')
  .patch(verifyToken, requireAnyPermission('orders:worker_dates', 'orders:edit'), updateOrderWorkerDates);

// Photo upload & delete for work orders
router.route('/orders/:id/photos')
  .post(verifyToken, requirePermission('orders:photos'), uploadOrderPhotos.array('photos', 10), uploadPhotos)
  .delete(verifyToken, requirePermission('orders:photos'), deleteAllPhotos);

router.route('/orders/:id/photos/:photoId')
  .delete(verifyToken, requirePermission('orders:photos'), deletePhoto);

export default router;

