import { orderService } from '../services/order.service.js';
import { r2Service } from '../services/r2.service.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getOrders = asyncHandler(async (req, res) => {
  const { search = '', status = 'all' } = req.query;
  const orders = await orderService.getAllOrders({ search, status });
  return ApiResponse.success(res, orders, 'Orders fetched successfully');
});

export const getOrderById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const order = await orderService.getOrderById(id);
  if (!order) {
    throw ApiError.notFound('Order not found');
  }
  return ApiResponse.success(res, order, 'Order details retrieved');
});

export const createOrder = asyncHandler(async (req, res) => {
  const { owner_name, truck_chassis_no } = req.body;

  if (!owner_name || !owner_name.trim()) {
    throw ApiError.badRequest('Owner name is required (मालिक का नाम आवश्यक है)');
  }
  if (!truck_chassis_no || !truck_chassis_no.trim()) {
    throw ApiError.badRequest('Truck/Chassis No is required (ट्रक / चेसिस नं आवश्यक है)');
  }

  const newOrder = await orderService.createOrder(req.body);
  return ApiResponse.created(res, newOrder, 'Work Order created successfully');
});

export const updateOrder = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { owner_name, truck_chassis_no } = req.body;

  if (owner_name !== undefined && !owner_name.trim()) {
    throw ApiError.badRequest('Owner name cannot be empty');
  }
  if (truck_chassis_no !== undefined && !truck_chassis_no.trim()) {
    throw ApiError.badRequest('Truck/Chassis No cannot be empty');
  }

  const updated = await orderService.updateOrder(id, req.body);
  if (!updated) {
    throw ApiError.notFound('Order not found');
  }

  return ApiResponse.success(res, updated, 'Order updated successfully');
});

export const toggleTaskDone = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { section, itemKey, done } = req.body;

  if (!section || !itemKey) {
    throw ApiError.badRequest('Section and itemKey are required');
  }

  const updated = await orderService.toggleTaskDone(id, { section, itemKey, done });
  if (!updated) {
    throw ApiError.notFound('Order not found');
  }

  return ApiResponse.success(res, updated, 'Task status updated');
});

export const updateOrderWorkerDates = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { section, itemKey, boxes } = req.body || {};

  if (!section || !Array.isArray(boxes)) {
    throw ApiError.badRequest('section and boxes array are required');
  }

  const updated = await orderService.updateWorkerDates(id, { section, itemKey, boxes });
  if (!updated) {
    throw ApiError.notFound('Order not found');
  }

  return ApiResponse.success(res, updated, 'Worker & Dates updated successfully');
});

export const deleteOrder = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const deleted = await orderService.deleteOrder(id);
  if (!deleted) {
    throw ApiError.notFound('Order not found or already deleted');
  }
  return ApiResponse.success(res, { id: Number(id) }, 'Order deleted successfully');
});

/**
 * Upload photos for an order (supports single or multiple photos)
 */
export const uploadPhotos = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const files = req.files;

  if (!files || files.length === 0) {
    throw ApiError.badRequest('Please select at least one photo to upload');
  }

  const existingOrder = await orderService.getOrderById(id);
  if (!existingOrder) {
    throw ApiError.notFound('Work order not found');
  }

  const photoType = req.body?.photoType === 'reference_design' ? 'reference_design' : 'work_progress';

  const uploadedList = await Promise.all(
    files.map(async (file) => {
      const uploaded = await r2Service.uploadPhoto({
        buffer: file.buffer,
        originalname: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        orderId: id,
      });
      return { ...uploaded, photoType };
    })
  );

  const updatedOrder = await orderService.addPhotosToOrder(id, uploadedList);
  return ApiResponse.success(res, updatedOrder, `${uploadedList.length} photo(s) uploaded successfully`);
});

/**
 * Delete a specific photo from an order
 */
export const deletePhoto = asyncHandler(async (req, res) => {
  const { id, photoId } = req.params;
  const updatedOrder = await orderService.deletePhotoFromOrder(id, photoId);
  if (!updatedOrder) {
    throw ApiError.notFound('Order not found');
  }
  return ApiResponse.success(res, updatedOrder, 'Photo deleted successfully');
});

/**
 * Delete all photos attached to an order
 */
export const deleteAllPhotos = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const photoType = req.query?.photoType || null;
  const updatedOrder = await orderService.deleteAllPhotosFromOrder(id, photoType);
  if (!updatedOrder) {
    throw ApiError.notFound('Order not found');
  }
  return ApiResponse.success(res, updatedOrder, 'All photos deleted successfully');
});

/**
 * Stream/Serve photo from Cloudflare R2 (reliable proxy for private R2 buckets)
 */
export const streamPhoto = asyncHandler(async (req, res) => {
  const { key } = req.query;
  if (!key) {
    throw ApiError.badRequest('Photo key is required');
  }

  try {
    const { stream, contentType, contentLength } = await r2Service.getObjectStream(key);
    res.setHeader('Content-Type', contentType);
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    stream.pipe(res);
  } catch (error) {
    throw ApiError.notFound('Image could not be retrieved from R2: ' + error.message);
  }
});

/**
 * Get current Order Badge Alert color threshold settings
 */
export const getOrderBadgeSettings = asyncHandler(async (req, res) => {
  const { settingService } = await import('../services/setting.service.js');
  const settings = await settingService.getOrderBadgeSettings();
  return ApiResponse.success(res, settings, 'Order badge settings retrieved');
});

/**
 * Update Order Badge Alert color threshold settings
 */
export const updateOrderBadgeSettings = asyncHandler(async (req, res) => {
  const { settingService } = await import('../services/setting.service.js');
  const updated = await settingService.saveOrderBadgeSettings(req.body);
  return ApiResponse.success(res, updated, 'Order badge settings updated successfully');
});

/**
 * Get custom dropdown options for work orders
 */
export const getOrderDropdownOptions = asyncHandler(async (req, res) => {
  const { settingService } = await import('../services/setting.service.js');
  const options = await settingService.getOrderDropdownOptions();
  return ApiResponse.success(res, options, 'Order dropdown options retrieved');
});

/**
 * Update custom dropdown options for work orders
 */
export const updateOrderDropdownOptions = asyncHandler(async (req, res) => {
  const { settingService } = await import('../services/setting.service.js');
  const updated = await settingService.saveOrderDropdownOptions(req.body);
  return ApiResponse.success(res, updated, 'Order dropdown options updated successfully');
});

/**
 * Get worker names list for Order section dropdowns (safe: returns only id & name, no sensitive data)
 */
export const getOrderWorkerOptions = asyncHandler(async (req, res) => {
  const { workerService } = await import('../services/worker.service.js');
  const workers = await workerService.getAllWorkers({});
  const list = Array.isArray(workers)
    ? workers.map((w) => ({ id: w.id, name: w.name })).filter((w) => w.name)
    : [];
  return ApiResponse.success(res, list, 'Order worker options retrieved');
});

