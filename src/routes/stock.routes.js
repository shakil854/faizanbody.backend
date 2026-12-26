import { Router } from 'express';
import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getItems,
  getItemById,
  createItem,
  updateItem,
  deleteItem,
  uploadStockItemPhoto,
  adjustStock,
  getItemTransactions,
  getAllTransactions,
  getStockSummary,
  getUsageAnalytics,
  getIssueOptions,
  rateWorkerMaterial,
  getDirectSellAccounts,
  directSellStock,
  getDirectSellHistory,
  returnDirectSell,
} from '../controllers/stock.controller.js';
import { verifyToken, requirePermission, requireAnyPermission } from '../middlewares/auth.middleware.js';
import { uploadStockPhoto } from '../middlewares/upload.middleware.js';

const router = Router();

// Summary metrics & Usage Analytics
router.get('/stock/summary', verifyToken, requirePermission('stock:view'), getStockSummary);
router.get('/stock/usage', verifyToken, requirePermission('stock:view'), getUsageAnalytics);
router.get('/stock/issue-options', verifyToken, requirePermission('stock:view'), getIssueOptions);
router.post('/stock/worker-rating', verifyToken, requirePermission('stock:adjust'), rateWorkerMaterial);

// Transactions audit log
router.get('/stock/transactions', verifyToken, requirePermission('stock:transactions'), getAllTransactions);

// Categories
router.route('/stock/categories')
  .get(verifyToken, requirePermission('stock:view'), getCategories)
  .post(verifyToken, requirePermission('stock:category'), createCategory);

router.route('/stock/categories/:id')
  .put(verifyToken, requirePermission('stock:category'), updateCategory)
  .delete(verifyToken, requirePermission('stock:category'), deleteCategory);

// Stock Items CRUD
router.post(
  '/stock/upload-photo',
  verifyToken,
  requireAnyPermission('stock:create', 'stock:edit'),
  uploadStockPhoto.any(),
  uploadStockItemPhoto
);

router.route('/stock/items')
  .get(verifyToken, requireAnyPermission('stock:view', 'stock:direct_sell'), getItems)
  .post(verifyToken, requirePermission('stock:create'), createItem);

router.route('/stock/items/:id')
  .get(verifyToken, requirePermission('stock:view'), getItemById)
  .put(verifyToken, requirePermission('stock:edit'), updateItem)
  .delete(verifyToken, requirePermission('stock:delete'), deleteItem);

// Direct Sell (Stock -> Truck Account)
// Accounts dropdown is available to any authenticated user (returns only party_name/truck_no/page_no, no balances)
router.get('/stock/direct-sell/accounts', verifyToken, getDirectSellAccounts);
router.get('/stock/direct-sell/history', verifyToken, requirePermission('stock:direct_sell'), getDirectSellHistory);
router.post('/stock/direct-sell', verifyToken, requirePermission('stock:direct_sell'), directSellStock);
router.delete('/stock/direct-sell/:id', verifyToken, requirePermission('stock:direct_sell'), returnDirectSell);

// Stock Adjustments (IN / OUT) & History
router.post('/stock/items/:id/adjust', verifyToken, requirePermission('stock:adjust'), adjustStock);
router.get('/stock/items/:id/transactions', verifyToken, requirePermission('stock:transactions'), getItemTransactions);

export default router;
