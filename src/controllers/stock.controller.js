import { stockService } from '../services/stock.service.js';
import { r2Service } from '../services/r2.service.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const hasUnitPricePermission = (user) =>
  user?.role === 'admin' ||
  (Array.isArray(user?.permissions) && user.permissions.includes('stock:unit_price'));

const sanitizeItemForUser = (item, canViewUnitPrice) => {
  if (!item || canViewUnitPrice) return item;
  const { unit_price, ...rest } = item;
  return rest;
};

const sanitizeUsageForUser = (analytics, canViewUnitPrice) => {
  if (!analytics || canViewUnitPrice) return analytics;
  const stripTxPrice = (tx) => {
    const { unit_price, ...rest } = tx;
    return rest;
  };
  return {
    ...analytics,
    byOrder: Array.isArray(analytics.byOrder)
      ? analytics.byOrder.map(({ total_value, items, ...rest }) => ({
          ...rest,
          items: Array.isArray(items) ? items.map(stripTxPrice) : items,
        }))
      : analytics.byOrder,
    byWorker: Array.isArray(analytics.byWorker)
      ? analytics.byWorker.map(({ total_value, items, ...rest }) => ({
          ...rest,
          items: Array.isArray(items) ? items.map(stripTxPrice) : items,
        }))
      : analytics.byWorker,
  };
};

/* ====================================================================
 * 🏷️ Categories
 * ==================================================================== */

export const getCategories = asyncHandler(async (req, res) => {
  const categories = await stockService.getAllCategories();
  return ApiResponse.success(res, categories, 'Categories fetched successfully');
});

export const createCategory = asyncHandler(async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) {
    throw ApiError.badRequest('Category name is required (कैटेगरी का नाम आवश्यक है)');
  }
  const category = await stockService.createCategory(name);
  return ApiResponse.created(res, category, 'Category created successfully');
});

export const updateCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  if (!name || !name.trim()) {
    throw ApiError.badRequest('Category name is required (કેટેગરીનું નામ જરૂરી છે)');
  }
  try {
    const updated = await stockService.updateCategory(id, name);
    return ApiResponse.success(res, updated, 'Category updated successfully');
  } catch (err) {
    if (err.message.includes('already exists') || err.message.includes('Category not found')) {
      throw ApiError.badRequest(err.message);
    }
    throw err;
  }
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  try {
    const deleted = await stockService.deleteCategory(id);
    if (!deleted) {
      throw ApiError.notFound('Category not found');
    }
    return ApiResponse.success(res, { id }, 'Category deleted successfully');
  } catch (err) {
    if (err.message.includes('Cannot delete category')) {
      throw ApiError.badRequest(err.message);
    }
    throw err;
  }
});

/* ====================================================================
 * 📦 Stock Items
 * ==================================================================== */

export const getItems = asyncHandler(async (req, res) => {
  const { search = '', category = 'all', lowStockOnly } = req.query;
  const items = await stockService.getAllItems({
    search,
    category,
    lowStockOnly: lowStockOnly === 'true' || lowStockOnly === true,
  });
  const canViewUnitPrice = hasUnitPricePermission(req.user);
  const safeItems = items.map((item) => sanitizeItemForUser(item, canViewUnitPrice));
  return ApiResponse.success(res, safeItems, 'Stock items fetched successfully');
});

export const getItemById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const item = await stockService.getItemById(id);
  if (!item) {
    throw ApiError.notFound('Stock item not found');
  }
  const canViewUnitPrice = hasUnitPricePermission(req.user);
  return ApiResponse.success(res, sanitizeItemForUser(item, canViewUnitPrice), 'Stock item details retrieved');
});

export const createItem = asyncHandler(async (req, res) => {
  const { name, category_name } = req.body;
  if (!name || !name.trim()) {
    throw ApiError.badRequest('Item name is required (आइटम का नाम आवश्यक है)');
  }
  if (!category_name || !category_name.trim()) {
    throw ApiError.badRequest('Category is required (कैटेगरी चुनना आवश्यक है)');
  }

  const canViewUnitPrice = hasUnitPricePermission(req.user);
  const payload = canViewUnitPrice ? req.body : (({ unit_price, ...rest }) => rest)(req.body);
  const newItem = await stockService.createItem(payload);
  return ApiResponse.created(res, sanitizeItemForUser(newItem, canViewUnitPrice), 'Stock item created successfully');
});

export const updateItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const canViewUnitPrice = hasUnitPricePermission(req.user);
  const payload = canViewUnitPrice ? req.body : (({ unit_price, ...rest }) => rest)(req.body);
  const updated = await stockService.updateItem(id, payload);
  if (!updated) {
    throw ApiError.notFound('Stock item not found');
  }
  return ApiResponse.success(res, sanitizeItemForUser(updated, canViewUnitPrice), 'Stock item updated successfully');
});

export const deleteItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const deleted = await stockService.deleteItem(id);
  if (!deleted) {
    throw ApiError.notFound('Stock item not found');
  }
  return ApiResponse.success(res, { id }, 'Stock item deleted successfully');
});

/**
 * Upload single stock item photo (via camera click or gallery file)
 */
export const uploadStockItemPhoto = asyncHandler(async (req, res) => {
  const file = req.file || (req.files && req.files[0]);

  if (!file) {
    throw ApiError.badRequest('Please select or capture a stock item photo');
  }

  const itemId = req.body.itemId || 'common';
  const uploaded = await r2Service.uploadStockPhoto({
    buffer: file.buffer,
    originalname: file.originalname,
    mimetype: file.mimetype,
    size: file.size,
    itemId,
  });

  return ApiResponse.success(res, uploaded, 'Stock item photo uploaded successfully');
});

/* ====================================================================
 * 🔄 Stock Adjustments & Movement History
 * ==================================================================== */

export const adjustStock = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    type,
    quantity,
    date,
    reference_note,
    worker_id,
    worker_name,
    order_id,
    order_no,
    truck_chassis_no,
  } = req.body;

  if (!type || !['IN', 'OUT', 'RETURN', 'ADJUSTMENT'].includes(type.toUpperCase())) {
    throw ApiError.badRequest('Valid type (IN, OUT, RETURN, or ADJUSTMENT) is required');
  }

  if (quantity === undefined || quantity === null || isNaN(Number(quantity))) {
    throw ApiError.badRequest('Valid quantity number is required');
  }

  try {
    const updated = await stockService.adjustStock(id, {
      type,
      quantity,
      date,
      reference_note,
      worker_id,
      worker_name,
      order_id,
      order_no,
      truck_chassis_no,
    });
    return ApiResponse.success(res, updated, 'Stock adjusted successfully');
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }
});

export const getUsageAnalytics = asyncHandler(async (req, res) => {
  const { workerId, orderId } = req.query;
  const analytics = await stockService.getUsageAnalytics({ workerId, orderId });
  const canViewUnitPrice = hasUnitPricePermission(req.user);
  return ApiResponse.success(res, sanitizeUsageForUser(analytics, canViewUnitPrice), 'Stock usage analytics fetched successfully');
});

export const getIssueOptions = asyncHandler(async (req, res) => {
  const options = await stockService.getIssueOptions();
  return ApiResponse.success(res, options, 'Stock issue dropdown options fetched');
});

export const rateWorkerMaterial = asyncHandler(async (req, res) => {
  const { worker_id, rating, note } = req.body;
  try {
    const result = await stockService.setWorkerMaterialRating(worker_id, rating, note);
    return ApiResponse.success(res, result, 'Worker material rating saved');
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }
});

export const getItemTransactions = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const history = await stockService.getItemTransactions(id);
  return ApiResponse.success(res, history, 'Item transaction history fetched');
});

export const getAllTransactions = asyncHandler(async (req, res) => {
  const { limit = 50 } = req.query;
  const history = await stockService.getAllTransactions({ limit });
  return ApiResponse.success(res, history, 'Stock movement audit log fetched');
});

export const getStockSummary = asyncHandler(async (req, res) => {
  const summary = await stockService.getStockSummary();
  return ApiResponse.success(res, summary, 'Stock summary metrics fetched');
});

export const getDirectSellAccounts = asyncHandler(async (req, res) => {
  const accounts = await stockService.getDirectSellAccounts();
  return ApiResponse.success(res, accounts, 'Truck accounts fetched for direct sell');
});

export const directSellStock = asyncHandler(async (req, res) => {
  const { truck_account_id, items, date, notes } = req.body;
  try {
    const result = await stockService.directSell({
      truck_account_id,
      items,
      date,
      notes,
    });
    const canViewUnitPrice = hasUnitPricePermission(req.user);
    const safeResult = {
      ...result,
      updated_items: Array.isArray(result.updated_items)
        ? result.updated_items.map((item) => sanitizeItemForUser(item, canViewUnitPrice))
        : [],
    };
    return ApiResponse.created(res, safeResult, 'Direct sell completed & added to truck account');
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }
});

export const getDirectSellHistory = asyncHandler(async (req, res) => {
  const history = await stockService.getDirectSellHistory();
  return ApiResponse.success(res, history, 'Direct sell history fetched');
});

export const returnDirectSell = asyncHandler(async (req, res) => {
  const { id } = req.params;
  try {
    const result = await stockService.returnDirectSell(id);
    const canViewUnitPrice = hasUnitPricePermission(req.user);
    const safeResult = {
      ...result,
      updated_items: Array.isArray(result.updated_items)
        ? result.updated_items.map((item) => sanitizeItemForUser(item, canViewUnitPrice))
        : [],
    };
    return ApiResponse.success(res, safeResult, 'Direct sell returned & stock restored');
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }
});
