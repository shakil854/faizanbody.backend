import db from '../config/db.js';
import { settingService } from './setting.service.js';
import { orderService } from './order.service.js';
import { truckAccountService } from './truckAccount.service.js';

// Safe in-memory fallback stores (Empty by default - Zero Dummy Data Rule)
const memoryQuotations = [];
const memoryCatalogItems = [];
let memoryBodyDefaults = null;

const parseJson = (val, fallback = []) => {
  if (!val) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
};

const formatDate = (val) => {
  if (!val) return '';
  try {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
  } catch { }
  return String(val).slice(0, 10);
};

const formatQuotationRow = (row) => {
  if (!row) return null;
  const items = parseJson(row.items, []);
  const bodyCalc = parseJson(row.body_calc, null);
  const approvedOrderIds = parseJson(row.approved_order_ids, null);
  return {
    id: row.id,
    quotation_no: row.quotation_no,
    quotation_date: formatDate(row.quotation_date),
    customer_name: row.customer_name,
    mobile_number: row.mobile_number || '',
    truck_chassis_no: row.truck_chassis_no || '',
    items: Array.isArray(items) ? items : [],
    body_calc: bodyCalc,
    total_weight: Number(row.total_weight) || 0,
    subtotal: Number(row.subtotal) || 0,
    extra_percent: Number(row.extra_percent) || 0,
    extra_amount: Number(row.extra_amount) || 0,
    discount_percent: Number(row.discount_percent) || 0,
    discount_amount: Number(row.discount_amount) || 0,
    final_price: Number(row.final_price) || 0,
    notes: row.notes || '',
    status: row.status || 'Draft',
    approved_order_id: row.approved_order_id ? Number(row.approved_order_id) : null,
    approved_order_ids: Array.isArray(approvedOrderIds) ? approvedOrderIds.map(Number).filter(Boolean) : [],
    approved_vehicle_count: row.approved_vehicle_count ? Number(row.approved_vehicle_count) : 1,
    approved_truck_account_id: row.approved_truck_account_id ? Number(row.approved_truck_account_id) : null,
    approved_truck_entry_id: row.approved_truck_entry_id ? Number(row.approved_truck_entry_id) : null,
    approved_truck_account_created: Boolean(row.approved_truck_account_created),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

const formatCatalogItemRow = (row) => {
  if (!row) return null;
  const variants = parseJson(row.variants, []);
  return {
    id: row.id,
    name: row.name,
    rate: Number(row.rate) || 0,
    unit: row.unit || 'Unit',
    variants: Array.isArray(variants) ? variants : [],
    sort_order: Number(row.sort_order) || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

class QuotationService {
  // =========================================================================
  // 1. Quotations List & CRUD
  // =========================================================================

  async getAllQuotations({ search = '', status = 'all' } = {}) {
    try {
      let sql = 'SELECT * FROM quotations';
      const conditions = [];
      const params = [];

      if (search && search.trim()) {
        const q = `%${search.trim()}%`;
        conditions.push(
          '(quotation_no LIKE ? OR customer_name LIKE ? OR mobile_number LIKE ? OR truck_chassis_no LIKE ?)'
        );
        params.push(q, q, q, q);
      }

      if (status && status !== 'all') {
        conditions.push('status = ?');
        params.push(status);
      }

      if (conditions.length > 0) {
        sql += ` WHERE ${conditions.join(' AND ')}`;
      }

      sql += ' ORDER BY quotation_date DESC, id DESC';

      const [rows] = await db.query(sql, params);
      return rows.map(formatQuotationRow);
    } catch (error) {
      console.warn('⚠️ [QuotationService DB Warning - Using Memory Store]:', error.message);
      let list = [...memoryQuotations];

      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(
          (o) =>
            o.quotation_no?.toLowerCase().includes(q) ||
            o.customer_name?.toLowerCase().includes(q) ||
            o.mobile_number?.includes(q) ||
            o.truck_chassis_no?.toLowerCase().includes(q)
        );
      }

      if (status && status !== 'all') {
        list = list.filter((o) => o.status === status);
      }

      list.sort((a, b) => b.id - a.id);
      return list.map(formatQuotationRow);
    }
  }

  async getQuotationById(id) {
    const numId = Number(id);
    try {
      const [rows] = await db.query('SELECT * FROM quotations WHERE id = ? LIMIT 1', [numId]);
      if (rows && rows.length > 0) {
        return formatQuotationRow(rows[0]);
      }
    } catch (error) {
      console.warn('⚠️ [QuotationService DB Warning - Using Memory Store]:', error.message);
      const found = memoryQuotations.find((o) => o.id === numId);
      if (found) return formatQuotationRow(found);
    }
    return null;
  }

  async generateNextQuotationNo() {
    const year = new Date().getFullYear();
    const prefix = `QT-${year}-`;
    try {
      const [rows] = await db.query(
        'SELECT quotation_no FROM quotations WHERE quotation_no LIKE ? ORDER BY id DESC LIMIT 1',
        [`${prefix}%`]
      );
      if (rows && rows.length > 0) {
        const lastNo = rows[0].quotation_no;
        const match = lastNo.match(/(\d+)$/);
        if (match) {
          const nextNum = Number(match[1]) + 1;
          return `${prefix}${String(nextNum).padStart(3, '0')}`;
        }
      }
    } catch { }
    return `${prefix}001`;
  }

  async createQuotation(data) {
    const quotationNo = data.quotation_no || (await this.generateNextQuotationNo());
    const formattedDate = formatDate(data.quotation_date || new Date());
    const customerName = (data.customer_name || '').trim();
    const mobileNumber = (data.mobile_number || '').trim();
    const truckChassisNo = (data.truck_chassis_no || '').trim();
    const notes = (data.notes || '').trim();
    const status = data.status || 'Draft';

    // Compute Item Amounts & Totals
    const items = Array.isArray(data.items) ? data.items : [];
    let itemsSubtotal = 0;
    const computedItems = items.map((it, idx) => {
      const isSelected = it.selected !== undefined
        ? Boolean(it.selected)
        : (Number(it.qty) > 0 || Number(it.amount) > 0);
      const rate = Number(it.rate) || 0;
      const qty = isSelected ? 1 : 0;
      const amount = isSelected ? rate : 0;
      itemsSubtotal += amount;
      return {
        id: it.id || `item_${idx + 1}`,
        name: (it.name || '').trim(),
        variant_name: (it.variant_name || '').trim(),
        selected: isSelected,
        qty,
        rate,
        amount,
        variants: Array.isArray(it.variants) ? it.variants : [],
      };
    });

    itemsSubtotal = Math.round(itemsSubtotal * 100) / 100;
    let bodyCalc = data.body_calc || null;
    if (typeof bodyCalc === 'string') {
      try {
        bodyCalc = JSON.parse(bodyCalc);
      } catch {
        bodyCalc = null;
      }
    }
    const bodyCalcJson = bodyCalc ? JSON.stringify(bodyCalc) : null;
    const bodyAmount = bodyCalc && typeof bodyCalc.total_amount === 'number' ? Number(bodyCalc.total_amount) : 0;
    const totalWeight = Number(data.total_weight ?? bodyCalc?.total_weight) || 0;

    const subtotal = data.subtotal !== undefined
      ? Number(data.subtotal)
      : Math.round((itemsSubtotal + bodyAmount) * 100) / 100;

    const extraPercent = Math.max(0, Number(data.extra_percent) || 0);
    const extraAmount = Math.round((subtotal * extraPercent) / 100 * 100) / 100;

    const baseForDiscount = subtotal + extraAmount;
    const discountPercent = Math.max(0, Number(data.discount_percent) || 0);
    const discountAmount = Math.round((baseForDiscount * discountPercent) / 100 * 100) / 100;

    const finalPrice = Math.max(0, Math.round((baseForDiscount - discountAmount) * 100) / 100);

    const itemsJson = JSON.stringify(computedItems);

    try {
      const sql = `
        INSERT INTO quotations (
          quotation_no, quotation_date, customer_name, mobile_number,
          truck_chassis_no, items, body_calc, total_weight, subtotal, extra_percent, extra_amount,
          discount_percent, discount_amount, final_price, notes, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;
      const params = [
        quotationNo,
        formattedDate,
        customerName,
        mobileNumber,
        truckChassisNo,
        itemsJson,
        bodyCalcJson,
        totalWeight,
        subtotal,
        extraPercent,
        extraAmount,
        discountPercent,
        discountAmount,
        finalPrice,
        notes,
        status,
      ];

      const [result] = await db.query(sql, params);
      if (bodyCalc && typeof bodyCalc === 'object') {
        this.persistBodyDefaultsFromCalc(bodyCalc, extraPercent).catch(() => {});
      }
      return this.getQuotationById(result.insertId);
    } catch (error) {
      console.warn('⚠️ [QuotationService DB Error - Saving to Memory]:', error.message);
      const newId = memoryQuotations.length > 0 ? Math.max(...memoryQuotations.map((q) => q.id)) + 1 : 1;
      const newQuotation = {
        id: newId,
        quotation_no: quotationNo,
        quotation_date: formattedDate,
        customer_name: customerName,
        mobile_number: mobileNumber,
        truck_chassis_no: truckChassisNo,
        items: computedItems,
        body_calc: bodyCalc,
        total_weight: totalWeight,
        subtotal,
        extra_percent: extraPercent,
        extra_amount: extraAmount,
        discount_percent: discountPercent,
        discount_amount: discountAmount,
        final_price: finalPrice,
        notes,
        status,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (bodyCalc && typeof bodyCalc === 'object') {
        this.persistBodyDefaultsFromCalc(bodyCalc, extraPercent).catch(() => {});
      }
      memoryQuotations.unshift(newQuotation);
      return formatQuotationRow(newQuotation);
    }
  }

  async updateQuotation(id, data) {
    const numId = Number(id);
    const existing = await this.getQuotationById(numId);
    if (!existing) {
      throw new Error(`Quotation #${id} not found`);
    }

    const quotationNo = data.quotation_no ?? existing.quotation_no;
    const formattedDate = formatDate(data.quotation_date ?? existing.quotation_date);
    const customerName = (data.customer_name ?? existing.customer_name).trim();
    const mobileNumber = (data.mobile_number ?? existing.mobile_number).trim();
    const truckChassisNo = (data.truck_chassis_no ?? existing.truck_chassis_no).trim();
    const notes = (data.notes ?? existing.notes).trim();
    const status = data.status ?? existing.status;

    // Recalculate Items & Totals
    const items = Array.isArray(data.items) ? data.items : existing.items;
    let itemsSubtotal = 0;
    const computedItems = items.map((it, idx) => {
      const isSelected = it.selected !== undefined
        ? Boolean(it.selected)
        : (Number(it.qty) > 0 || Number(it.amount) > 0);
      const rate = Number(it.rate) || 0;
      const qty = isSelected ? 1 : 0;
      const amount = isSelected ? rate : 0;
      itemsSubtotal += amount;
      return {
        id: it.id || `item_${idx + 1}`,
        name: (it.name || '').trim(),
        variant_name: (it.variant_name || '').trim(),
        selected: isSelected,
        qty,
        rate,
        amount,
        variants: Array.isArray(it.variants) ? it.variants : [],
      };
    });

    itemsSubtotal = Math.round(itemsSubtotal * 100) / 100;
    let bodyCalc = data.body_calc !== undefined ? data.body_calc : existing.body_calc;
    if (typeof bodyCalc === 'string') {
      try {
        bodyCalc = JSON.parse(bodyCalc);
      } catch {
        bodyCalc = existing.body_calc;
      }
    }
    const bodyCalcJson = bodyCalc ? JSON.stringify(bodyCalc) : null;
    const bodyAmount = bodyCalc && typeof bodyCalc.total_amount === 'number' ? Number(bodyCalc.total_amount) : 0;
    const totalWeight = Number(data.total_weight ?? existing.total_weight ?? bodyCalc?.total_weight) || 0;

    const subtotal = data.subtotal !== undefined
      ? Number(data.subtotal)
      : Math.round((itemsSubtotal + bodyAmount) * 100) / 100;

    const extraPercent = Math.max(0, Number(data.extra_percent ?? existing.extra_percent) || 0);
    const extraAmount = Math.round((subtotal * extraPercent) / 100 * 100) / 100;

    const baseForDiscount = subtotal + extraAmount;
    const discountPercent = Math.max(0, Number(data.discount_percent ?? existing.discount_percent) || 0);
    const discountAmount = Math.round((baseForDiscount * discountPercent) / 100 * 100) / 100;

    const finalPrice = Math.max(0, Math.round((baseForDiscount - discountAmount) * 100) / 100);

    const itemsJson = JSON.stringify(computedItems);

    try {
      const sql = `
        UPDATE quotations SET
          quotation_no = ?,
          quotation_date = ?,
          customer_name = ?,
          mobile_number = ?,
          truck_chassis_no = ?,
          items = ?,
          body_calc = ?,
          total_weight = ?,
          subtotal = ?,
          extra_percent = ?,
          extra_amount = ?,
          discount_percent = ?,
          discount_amount = ?,
          final_price = ?,
          notes = ?,
          status = ?
        WHERE id = ?
      `;
      const params = [
        quotationNo,
        formattedDate,
        customerName,
        mobileNumber,
        truckChassisNo,
        itemsJson,
        bodyCalcJson,
        totalWeight,
        subtotal,
        extraPercent,
        extraAmount,
        discountPercent,
        discountAmount,
        finalPrice,
        notes,
        status,
        numId,
      ];

      await db.query(sql, params);
      if (bodyCalc && typeof bodyCalc === 'object') {
        this.persistBodyDefaultsFromCalc(bodyCalc, extraPercent).catch(() => {});
      }
      return this.getQuotationById(numId);
    } catch (error) {
      console.warn('⚠️ [QuotationService DB Error - Updating Memory]:', error.message);
      const idx = memoryQuotations.findIndex((q) => q.id === numId);
      if (idx !== -1) {
        memoryQuotations[idx] = {
          ...memoryQuotations[idx],
          quotation_no: quotationNo,
          quotation_date: formattedDate,
          customer_name: customerName,
          mobile_number: mobileNumber,
          truck_chassis_no: truckChassisNo,
          items: computedItems,
          body_calc: bodyCalc,
          total_weight: totalWeight,
          subtotal,
          extra_percent: extraPercent,
          extra_amount: extraAmount,
          discount_percent: discountPercent,
          discount_amount: discountAmount,
          final_price: finalPrice,
          notes,
          status,
          updated_at: new Date().toISOString(),
        };
        if (bodyCalc && typeof bodyCalc === 'object') {
          this.persistBodyDefaultsFromCalc(bodyCalc).catch(() => {});
        }
        return formatQuotationRow(memoryQuotations[idx]);
      }
      throw error;
    }
  }

  async deleteQuotation(id) {
    const numId = Number(id);
    try {
      await db.query('DELETE FROM quotations WHERE id = ?', [numId]);
      return true;
    } catch (error) {
      console.warn('⚠️ [QuotationService DB Error - Deleting from Memory]:', error.message);
      const idx = memoryQuotations.findIndex((q) => q.id === numId);
      if (idx !== -1) {
        memoryQuotations.splice(idx, 1);
        return true;
      }
      throw error;
    }
  }

  /**
   * Helper to persist approval tracking fields safely in SQL & Memory
   */
  async _setApprovalTracking(
    numId,
    { status, orderId, orderIds = null, vehicleCount = 1, truckAccountId, truckEntryId, truckAccountCreated }
  ) {
    const serializedOrderIds = Array.isArray(orderIds) && orderIds.length > 0 ? JSON.stringify(orderIds) : null;
    try {
      await db.query(
        `UPDATE quotations
         SET status = ?, approved_order_id = ?, approved_order_ids = ?, approved_vehicle_count = ?, approved_truck_account_id = ?, approved_truck_entry_id = ?, approved_truck_account_created = ?
         WHERE id = ?`,
        [
          status,
          orderId,
          serializedOrderIds,
          vehicleCount,
          truckAccountId,
          truckEntryId,
          truckAccountCreated ? 1 : 0,
          numId,
        ]
      );
    } catch (err) {
      console.warn('⚠️ [QuotationService _setApprovalTracking DB Fallback]:', err.message);
      const idx = memoryQuotations.findIndex((q) => q.id === numId);
      if (idx !== -1) {
        memoryQuotations[idx] = {
          ...memoryQuotations[idx],
          status,
          approved_order_id: orderId,
          approved_order_ids: Array.isArray(orderIds) ? orderIds : [],
          approved_vehicle_count: vehicleCount,
          approved_truck_account_id: truckAccountId,
          approved_truck_entry_id: truckEntryId,
          approved_truck_account_created: truckAccountCreated ? 1 : 0,
        };
      }
    }
    return this.getQuotationById(numId);
  }

  /**
   * Admin Approve Quotation:
   * 1. Marks quotation status as 'Approved'
   * 2. Creates N Incoming Work Orders (1..vehicleCount) with owner_name, mobile_number, order_date, and each truck's chassis number
   * 3. Finds an existing Truck Account (by party_name / truck_no / phone) OR creates one if none exists,
   *    then posts (final_price * vehicleCount) as a combined Udhar entry.
   */
  async approveQuotation(id, { vehicleCount = 1, chassisNumbers = [] } = {}) {
    const numId = Number(id);
    const quote = await this.getQuotationById(numId);
    if (!quote) {
      const err = new Error(`Quotation #${id} not found`);
      err.statusCode = 404;
      throw err;
    }
    if (quote.status === 'Approved') {
      const err = new Error('Quotation is already approved');
      err.statusCode = 400;
      throw err;
    }

    const count = Math.max(1, Math.min(50, Math.floor(Number(vehicleCount) || 1)));
    const todayStr = new Date().toISOString().split('T')[0];
    const orderDate = quote.quotation_date || todayStr;

    const resolvedChassisList = Array.from({ length: count }, (_, idx) => {
      if (Array.isArray(chassisNumbers) && chassisNumbers[idx] !== undefined) {
        return String(chassisNumbers[idx] || '').trim();
      }
      if (idx === 0) {
        return (quote.truck_chassis_no || '').trim();
      }
      return '';
    });

    // 1. Create N Incoming Work Orders
    const batchGroupId = count > 1 ? `QT-${quote.id}` : null;
    const createdOrders = [];
    for (let i = 0; i < count; i += 1) {
      const suffix = count > 1 ? ` (ગાડી ${i + 1}/${count})` : '';
      const createdOrder = await orderService.createOrder({
        order_date: orderDate,
        owner_name: quote.customer_name || '',
        mobile_number: quote.mobile_number || '',
        truck_chassis_no: resolvedChassisList[i] || '',
        status: 'Incoming',
        quotation_id: quote.id,
        batch_group_id: batchGroupId,
        notes: `Approved from Quotation ${quote.quotation_no}${suffix}${quote.notes ? ` • ${quote.notes}` : ''}`,
      });
      if (createdOrder) {
        createdOrders.push(createdOrder);
      }
    }
    const createdOrderIds = createdOrders.map((o) => Number(o.id)).filter(Boolean);

    // 2. Check if Truck Account already exists before creating a new one
    const firstChassis = resolvedChassisList.find(Boolean) || (quote.truck_chassis_no || '').trim();
    const cleanName = (quote.customer_name || '').trim().toLowerCase();
    const cleanTruck = firstChassis.toLowerCase();
    const cleanPhone = (quote.mobile_number || '').replace(/[^0-9]/g, '');

    const allTruckAccounts = await truckAccountService.getAllAccounts();
    const existingAccount = allTruckAccounts.find((acc) => {
      const accName = (acc.party_name || '').trim().toLowerCase();
      const accTruck = (acc.truck_no || '').trim().toLowerCase();
      const accPhone = (acc.phone || '').replace(/[^0-9]/g, '');
      if (cleanName && accName === cleanName) return true;
      if (cleanTruck && accTruck && accTruck === cleanTruck) return true;
      if (cleanPhone.length >= 10 && accPhone && accPhone.endsWith(cleanPhone.slice(-10))) return true;
      return false;
    });

    let targetTruckAccount = existingAccount || null;
    let truckAccountCreated = false;

    if (!targetTruckAccount) {
      targetTruckAccount = await truckAccountService.createAccount({
        party_name: quote.customer_name || '',
        truck_no: firstChassis,
        phone: quote.mobile_number || '',
        notes: `Created from Approved Quotation ${quote.quotation_no}`,
      });
      truckAccountCreated = true;
    }

    // 3. Add combined Final Price (unitPrice * count) as Udhar entry to the target Truck Account
    const unitPrice = Number(quote.final_price) || 0;
    const totalAmount = Math.round(unitPrice * count * 100) / 100;
    let createdEntry = null;
    if (targetTruckAccount && totalAmount > 0) {
      const particulars =
        count > 1
          ? `Quotation ${quote.quotation_no} - ${count} ગાડી બોડી બિલ (₹${unitPrice.toLocaleString('en-IN')} × ${count})`
          : `Quotation ${quote.quotation_no} - ગાડી બોડી બિલ`;

      createdEntry = await truckAccountService.addEntry(targetTruckAccount.id, {
        type: 'udhar',
        amount: totalAmount,
        date: orderDate,
        particulars,
        payment_mode: 'Cash',
        add_to_rojmed: false,
      });
    }

    // 4. Persist approval tracking IDs on the quotation so Unapprove can cleanly roll back
    const updatedQuote = await this._setApprovalTracking(numId, {
      status: 'Approved',
      orderId: createdOrderIds[0] || null,
      orderIds: createdOrderIds,
      vehicleCount: count,
      truckAccountId: targetTruckAccount?.id || null,
      truckEntryId: createdEntry?.id || null,
      truckAccountCreated,
    });

    const updatedTruckAccount = targetTruckAccount
      ? await truckAccountService.getAccountById(targetTruckAccount.id)
      : null;

    return {
      quotation: updatedQuote,
      order: createdOrders[0] || null,
      orders: createdOrders,
      vehicleCount: count,
      totalAmount,
      truckAccount: updatedTruckAccount,
      reusedExistingTruckAccount: !truckAccountCreated,
    };
  }

  /**
   * Admin Unapprove Quotation:
   * Safely reverts an accidental approval:
   * 1. Removes all auto-created Incoming Work Orders (if any)
   * 2. Removes the auto-created Udhar entry from the Truck Account
   * 3. If a brand-new Truck Account was created for this approval (and has no other entries), removes it;
   *    otherwise keeps the existing Truck Account 100% intact
   * 4. Reverts quotation status back to 'Draft'
   */
  async unapproveQuotation(id) {
    const numId = Number(id);
    const quote = await this.getQuotationById(numId);
    if (!quote) {
      const err = new Error(`Quotation #${id} not found`);
      err.statusCode = 404;
      throw err;
    }
    if (quote.status !== 'Approved') {
      const err = new Error('Quotation is not currently approved');
      err.statusCode = 400;
      throw err;
    }

    // 1. Delete all auto-created Incoming Orders if tracked
    const orderIdsToDelete =
      Array.isArray(quote.approved_order_ids) && quote.approved_order_ids.length > 0
        ? quote.approved_order_ids
        : quote.approved_order_id
        ? [quote.approved_order_id]
        : [];

    for (const orderId of orderIdsToDelete) {
      await orderService.deleteOrder(orderId).catch(() => {});
    }

    // 2. Delete auto-created Udhar entry (and remove newly created empty Truck Account if applicable)
    if (quote.approved_truck_account_id) {
      if (quote.approved_truck_entry_id) {
        await truckAccountService
          .deleteEntry(quote.approved_truck_account_id, quote.approved_truck_entry_id)
          .catch(() => {});
      }
      if (quote.approved_truck_account_created) {
        const acc = await truckAccountService.getAccountById(quote.approved_truck_account_id).catch(() => null);
        if (acc && (!acc.entries || acc.entries.length === 0)) {
          await truckAccountService.deleteAccount(quote.approved_truck_account_id).catch(() => {});
        }
      }
    }

    // 3. Revert status to Draft & clear approval tracking IDs
    const updatedQuote = await this._setApprovalTracking(numId, {
      status: 'Draft',
      orderId: null,
      orderIds: null,
      vehicleCount: 1,
      truckAccountId: null,
      truckEntryId: null,
      truckAccountCreated: false,
    });

    return {
      quotation: updatedQuote,
      revertedOrderId: quote.approved_order_id || null,
      revertedOrderIds: orderIdsToDelete,
      revertedTruckAccountId: quote.approved_truck_account_id || null,
    };
  }

  // =========================================================================
  // 1.1 Body Calculation Defaults (બોડી માપ, વજન અને ભાવ કાયમી ડેટાબેઝ સેવિંગ)
  // Stores and retrieves default weight and bhav for all 6 body items:
  // 1. Taliyu (Floor)
  // 2. Side
  // 3. Dhoka
  // 4. Thambhla
  // 5. Purchuran
  // 6. Machado
  // =========================================================================

  async getBodyDefaults() {
    try {
      const saved = await settingService.getSetting('quotation_body_defaults', null);
      if (saved && typeof saved === 'object') {
        return saved;
      }
    } catch (err) {
      console.warn('⚠️ [QuotationService] Failed to get body defaults from DB:', err.message);
    }
    return memoryBodyDefaults;
  }

  async saveBodyDefaults(data) {
    if (!data || typeof data !== 'object') {
      throw new Error('Invalid body defaults data');
    }

    const cleaned = {
      taliyu: {
        selected_option_index: Number(data.taliyu?.selected_option_index) || 0,
        options: Array.isArray(data.taliyu?.options)
          ? data.taliyu.options.map((opt, i) => ({
              id: opt.id || String(i + 1),
              name: (opt.name || '').trim(),
              weight_per_sqft: opt.weight_per_sqft !== undefined && opt.weight_per_sqft !== null ? String(opt.weight_per_sqft) : '',
              rate: opt.rate !== undefined && opt.rate !== null ? String(opt.rate) : '',
            }))
          : [],
      },
      side: {
        selected_option_index: Number(data.side?.selected_option_index) || 0,
        options: Array.isArray(data.side?.options)
          ? data.side.options.map((opt, i) => ({
              id: opt.id || String(i + 1),
              name: (opt.name || '').trim(),
              weight_per_sqft: opt.weight_per_sqft !== undefined && opt.weight_per_sqft !== null ? String(opt.weight_per_sqft) : '',
              rate: opt.rate !== undefined && opt.rate !== null ? String(opt.rate) : '',
            }))
          : [],
      },
      dhoka: {
        weight_per_piece: data.dhoka?.weight_per_piece !== undefined && data.dhoka?.weight_per_piece !== null ? String(data.dhoka.weight_per_piece) : '',
        rate: data.dhoka?.rate !== undefined && data.dhoka?.rate !== null ? String(data.dhoka.rate) : '',
      },
      thambhla: {
        weight_per_foot: data.thambhla?.weight_per_foot !== undefined && data.thambhla?.weight_per_foot !== null ? String(data.thambhla.weight_per_foot) : '',
        rate: data.thambhla?.rate !== undefined && data.thambhla?.rate !== null ? String(data.thambhla.rate) : '',
      },
      purchuran: {
        enabled: Boolean(data.purchuran?.enabled ?? false),
        selected_option_index: typeof data.purchuran?.selected_option_index === 'number' ? data.purchuran.selected_option_index : 0,
        options: Array.isArray(data.purchuran?.options)
          ? data.purchuran.options.map((opt, i) => ({
              id: opt.id || String(i + 1),
              name: opt.name !== undefined ? String(opt.name) : '',
              weight: opt.weight !== undefined && opt.weight !== null ? String(opt.weight) : (opt.qty !== undefined && opt.qty !== null ? String(opt.qty) : ''),
              rate: opt.rate !== undefined && opt.rate !== null ? String(opt.rate) : '',
            }))
          : [],
        weight: data.purchuran?.weight !== undefined && data.purchuran?.weight !== null ? String(data.purchuran.weight) : '',
        rate: data.purchuran?.rate !== undefined && data.purchuran?.rate !== null ? String(data.purchuran.rate) : '',
        amount: data.purchuran?.amount !== undefined && data.purchuran?.amount !== null
          ? String(data.purchuran.amount)
          : (data.purchuran?.rate !== undefined && data.purchuran?.rate !== null ? String(data.purchuran.rate) : ''),
      },
      machado: {
        enabled: Boolean(data.machado?.enabled ?? false),
        selected_option_index: typeof data.machado?.selected_option_index === 'number' ? data.machado.selected_option_index : 0,
        options: Array.isArray(data.machado?.options)
          ? data.machado.options.map((opt, i) => ({
              id: opt.id || String(i + 1),
              name: opt.name !== undefined ? String(opt.name) : '',
              weight: opt.weight !== undefined && opt.weight !== null ? String(opt.weight) : (opt.qty !== undefined && opt.qty !== null ? String(opt.qty) : ''),
              rate: opt.rate !== undefined && opt.rate !== null ? String(opt.rate) : '',
            }))
          : [],
        weight: data.machado?.weight !== undefined && data.machado?.weight !== null ? String(data.machado.weight) : '',
        rate: data.machado?.rate !== undefined && data.machado?.rate !== null ? String(data.machado.rate) : '',
        amount: data.machado?.amount !== undefined && data.machado?.amount !== null
          ? String(data.machado.amount)
          : (data.machado?.rate !== undefined && data.machado?.rate !== null ? String(data.machado.rate) : ''),
      },
      monofo: {
        enabled: Boolean((data.monofo?.enabled ?? data.mpnfo?.enabled) ?? false),
        amount: data.monofo?.amount !== undefined && data.monofo?.amount !== null
          ? String(data.monofo.amount)
          : (data.mpnfo?.amount !== undefined && data.mpnfo?.amount !== null ? String(data.mpnfo.amount) : ''),
      },
      mpnfo: {
        enabled: Boolean((data.mpnfo?.enabled ?? data.monofo?.enabled) ?? false),
        amount: data.mpnfo?.amount !== undefined && data.mpnfo?.amount !== null
          ? String(data.mpnfo.amount)
          : (data.monofo?.amount !== undefined && data.monofo?.amount !== null ? String(data.monofo.amount) : ''),
      },
      extra_percent: data.extra_percent !== undefined && data.extra_percent !== null
        ? String(data.extra_percent)
        : (memoryBodyDefaults?.extra_percent !== undefined ? String(memoryBodyDefaults.extra_percent) : ''),
    };

    try {
      await settingService.setSetting(
        'quotation_body_defaults',
        cleaned,
        'Persistent Default Body Calculation Rates & Weights for Quotations'
      );
    } catch (err) {
      console.warn('⚠️ [QuotationService] Failed to persist body defaults to DB, using memory:', err.message);
    }
    memoryBodyDefaults = cleaned;
    return cleaned;
  }

  async persistBodyDefaultsFromCalc(bodyCalc, extraPercent = null) {
    if (!bodyCalc || typeof bodyCalc !== 'object') return;
    try {
      const existing = (await this.getBodyDefaults()) || {};

      const tOpts = Array.isArray(bodyCalc.taliyu?.options) && bodyCalc.taliyu.options.length > 0
        ? bodyCalc.taliyu.options
        : existing.taliyu?.options || [];

      const sOpts = Array.isArray(bodyCalc.side?.options) && bodyCalc.side.options.length > 0
        ? bodyCalc.side.options
        : existing.side?.options || [];

      const pOpts = Array.isArray(bodyCalc.purchuran?.options) && bodyCalc.purchuran.options.length > 0
        ? bodyCalc.purchuran.options.map((opt, i) => ({
            id: opt.id || String(i + 1),
            name: opt.name !== undefined ? String(opt.name) : '',
            weight: opt.weight !== undefined && opt.weight !== null ? String(opt.weight) : (opt.qty !== undefined && opt.qty !== null ? String(opt.qty) : ''),
            rate: opt.rate !== undefined && opt.rate !== null ? String(opt.rate) : '',
          }))
        : existing.purchuran?.options || [];

      const mOpts = Array.isArray(bodyCalc.machado?.options) && bodyCalc.machado.options.length > 0
        ? bodyCalc.machado.options.map((opt, i) => ({
            id: opt.id || String(i + 1),
            name: opt.name !== undefined ? String(opt.name) : '',
            weight: opt.weight !== undefined && opt.weight !== null ? String(opt.weight) : (opt.qty !== undefined && opt.qty !== null ? String(opt.qty) : ''),
            rate: opt.rate !== undefined && opt.rate !== null ? String(opt.rate) : '',
          }))
        : existing.machado?.options || [];

      const bodyDefaults = {
        taliyu: {
          selected_option_index: bodyCalc.taliyu?.selected_option_index ?? existing.taliyu?.selected_option_index ?? 0,
          options: tOpts,
        },
        side: {
          selected_option_index: bodyCalc.side?.selected_option_index ?? existing.side?.selected_option_index ?? 0,
          options: sOpts,
        },
        dhoka: {
          weight_per_piece: (bodyCalc.dhoka?.weight_per_piece !== undefined && bodyCalc.dhoka?.weight_per_piece !== '')
            ? String(bodyCalc.dhoka.weight_per_piece)
            : (existing.dhoka?.weight_per_piece ?? ''),
          rate: (bodyCalc.dhoka?.rate !== undefined && bodyCalc.dhoka?.rate !== '')
            ? String(bodyCalc.dhoka.rate)
            : (existing.dhoka?.rate ?? ''),
        },
        thambhla: {
          weight_per_foot: (bodyCalc.thambhla?.weight_per_foot !== undefined && bodyCalc.thambhla?.weight_per_foot !== '')
            ? String(bodyCalc.thambhla.weight_per_foot)
            : (existing.thambhla?.weight_per_foot ?? ''),
          rate: (bodyCalc.thambhla?.rate !== undefined && bodyCalc.thambhla?.rate !== '')
            ? String(bodyCalc.thambhla.rate)
            : (existing.thambhla?.rate ?? ''),
        },
        purchuran: {
          enabled: Boolean(bodyCalc.purchuran?.enabled ?? existing.purchuran?.enabled ?? false),
          selected_option_index: bodyCalc.purchuran?.selected_option_index ?? existing.purchuran?.selected_option_index ?? 0,
          options: pOpts,
          weight: (bodyCalc.purchuran?.weight !== undefined && String(bodyCalc.purchuran.weight).trim() !== '')
            ? String(bodyCalc.purchuran.weight)
            : (existing.purchuran?.weight ?? ''),
          rate: (bodyCalc.purchuran?.rate !== undefined && String(bodyCalc.purchuran.rate).trim() !== '')
            ? String(bodyCalc.purchuran.rate)
            : (existing.purchuran?.rate ?? ''),
          amount: (bodyCalc.purchuran?.amount !== undefined && String(bodyCalc.purchuran.amount).trim() !== '')
            ? String(bodyCalc.purchuran.amount)
            : (existing.purchuran?.amount ?? existing.purchuran?.rate ?? ''),
        },
        machado: {
          enabled: Boolean(bodyCalc.machado?.enabled ?? existing.machado?.enabled ?? false),
          selected_option_index: bodyCalc.machado?.selected_option_index ?? existing.machado?.selected_option_index ?? 0,
          options: mOpts,
          weight: (bodyCalc.machado?.weight !== undefined && String(bodyCalc.machado.weight).trim() !== '')
            ? String(bodyCalc.machado.weight)
            : (existing.machado?.weight ?? ''),
          rate: (bodyCalc.machado?.rate !== undefined && String(bodyCalc.machado.rate).trim() !== '')
            ? String(bodyCalc.machado.rate)
            : (existing.machado?.rate ?? ''),
          amount: (bodyCalc.machado?.amount !== undefined && String(bodyCalc.machado.amount).trim() !== '')
            ? String(bodyCalc.machado.amount)
            : (existing.machado?.amount ?? existing.machado?.rate ?? ''),
        },
        monofo: {
          enabled: Boolean(bodyCalc.monofo?.enabled ?? bodyCalc.mpnfo?.enabled ?? existing.monofo?.enabled ?? existing.mpnfo?.enabled ?? false),
          amount: (bodyCalc.monofo?.amount !== undefined && String(bodyCalc.monofo.amount).trim() !== '')
            ? String(bodyCalc.monofo.amount)
            : ((bodyCalc.mpnfo?.amount !== undefined && String(bodyCalc.mpnfo.amount).trim() !== '')
              ? String(bodyCalc.mpnfo.amount)
              : (existing.monofo?.amount || existing.mpnfo?.amount || '10000')),
        },
        mpnfo: {
          enabled: Boolean(bodyCalc.mpnfo?.enabled ?? bodyCalc.monofo?.enabled ?? existing.mpnfo?.enabled ?? existing.monofo?.enabled ?? false),
          amount: (bodyCalc.mpnfo?.amount !== undefined && String(bodyCalc.mpnfo.amount).trim() !== '')
            ? String(bodyCalc.mpnfo.amount)
            : ((bodyCalc.monofo?.amount !== undefined && String(bodyCalc.monofo.amount).trim() !== '')
              ? String(bodyCalc.monofo.amount)
              : (existing.mpnfo?.amount || existing.monofo?.amount || '10000')),
        },
        extra_percent: extraPercent !== undefined && extraPercent !== null
          ? String(extraPercent)
          : (existing.extra_percent !== undefined ? String(existing.extra_percent) : ''),
      };

      await this.saveBodyDefaults(bodyDefaults);
    } catch (err) {
      console.warn('⚠️ [QuotationService] Failed to auto-persist body defaults from calculation:', err.message);
    }
  }

  // =========================================================================
  // 2. Saved Items & Rates Master Catalog (वस्तु और रेट सेविंग)
  // =========================================================================

  async getCatalogItems() {
    try {
      const [rows] = await db.query('SELECT * FROM quotation_items_catalog ORDER BY sort_order ASC, id ASC');
      return rows.map(formatCatalogItemRow);
    } catch (error) {
      console.warn('⚠️ [QuotationService Catalog DB Error - Using Memory]:', error.message);
      return [...memoryCatalogItems]
        .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || (a.id || 0) - (b.id || 0))
        .map(formatCatalogItemRow);
    }
  }

  async saveCatalogItem(data) {
    const name = (data.name || '').trim();
    if (!name) throw new Error('Item name is required');
    const rate = Number(data.rate) || 0;
    const unit = (data.unit || 'Unit').trim();
    const sort_order = (data.sort_order !== undefined && data.sort_order !== null && !isNaN(data.sort_order))
      ? Number(data.sort_order)
      : null;
    const variants = Array.isArray(data.variants)
      ? data.variants.map((v) => ({
        name: (v.name || '').trim(),
        rate: Number(v.rate) || 0,
      }))
      : [];
    const variantsJson = JSON.stringify(variants);

    const numId = data.id ? Number(data.id) : null;

    try {
      if (numId) {
        // Update existing item
        let sql;
        let params;
        if (sort_order !== null) {
          sql = `
            UPDATE quotation_items_catalog SET
              name = ?, rate = ?, unit = ?, variants = ?, sort_order = ?
            WHERE id = ?
          `;
          params = [name, rate, unit, variantsJson, sort_order, numId];
        } else {
          sql = `
            UPDATE quotation_items_catalog SET
              name = ?, rate = ?, unit = ?, variants = ?
            WHERE id = ?
          `;
          params = [name, rate, unit, variantsJson, numId];
        }
        await db.query(sql, params);
        const [rows] = await db.query('SELECT * FROM quotation_items_catalog WHERE id = ? LIMIT 1', [numId]);
        return formatCatalogItemRow(rows[0]);
      } else {
        // Insert new item or update if same name exists
        const [existing] = await db.query('SELECT id FROM quotation_items_catalog WHERE LOWER(name) = LOWER(?) LIMIT 1', [name]);
        if (existing && existing.length > 0) {
          const existId = existing[0].id;
          let sql;
          let params;
          if (sort_order !== null) {
            sql = `
              UPDATE quotation_items_catalog SET
                rate = ?, unit = ?, variants = ?, sort_order = ?
              WHERE id = ?
            `;
            params = [rate, unit, variantsJson, sort_order, existId];
          } else {
            sql = `
              UPDATE quotation_items_catalog SET
                rate = ?, unit = ?, variants = ?
              WHERE id = ?
            `;
            params = [rate, unit, variantsJson, existId];
          }
          await db.query(sql, params);
          const [rows] = await db.query('SELECT * FROM quotation_items_catalog WHERE id = ? LIMIT 1', [existId]);
          return formatCatalogItemRow(rows[0]);
        } else {
          // If sort_order not provided, put at bottom (max + 1)
          let finalSortOrder = sort_order;
          if (finalSortOrder === null || finalSortOrder === undefined) {
            const [maxRows] = await db.query('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM quotation_items_catalog');
            finalSortOrder = (maxRows[0]?.max_order || 0) + 1;
          }

          const sql = `
            INSERT INTO quotation_items_catalog (name, rate, unit, variants, sort_order)
            VALUES (?, ?, ?, ?, ?)
          `;
          const [result] = await db.query(sql, [name, rate, unit, variantsJson, finalSortOrder]);
          const [rows] = await db.query('SELECT * FROM quotation_items_catalog WHERE id = ? LIMIT 1', [result.insertId]);
          return formatCatalogItemRow(rows[0]);
        }
      }
    } catch (error) {
      console.warn('⚠️ [QuotationService Catalog DB Error - Saving Memory]:', error.message);
      if (numId) {
        const idx = memoryCatalogItems.findIndex((it) => it.id === numId);
        if (idx !== -1) {
          memoryCatalogItems[idx] = {
            ...memoryCatalogItems[idx],
            name,
            rate,
            unit,
            variants,
            sort_order: sort_order !== null ? sort_order : memoryCatalogItems[idx].sort_order,
            updated_at: new Date().toISOString(),
          };
          return formatCatalogItemRow(memoryCatalogItems[idx]);
        }
      }
      const existingIdx = memoryCatalogItems.findIndex((it) => it.name.toLowerCase() === name.toLowerCase());
      if (existingIdx !== -1) {
        memoryCatalogItems[existingIdx] = {
          ...memoryCatalogItems[existingIdx],
          rate,
          unit,
          variants,
          sort_order: sort_order !== null ? sort_order : memoryCatalogItems[existingIdx].sort_order,
          updated_at: new Date().toISOString(),
        };
        return formatCatalogItemRow(memoryCatalogItems[existingIdx]);
      }
      const newId = memoryCatalogItems.length > 0 ? Math.max(...memoryCatalogItems.map((i) => i.id)) + 1 : 1;
      const maxOrder = memoryCatalogItems.length > 0 ? Math.max(...memoryCatalogItems.map((i) => i.sort_order || 0)) : 0;
      const newItem = {
        id: newId,
        name,
        rate,
        unit,
        variants,
        sort_order: sort_order !== null ? sort_order : (maxOrder + 1),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      memoryCatalogItems.push(newItem);
      return formatCatalogItemRow(newItem);
    }
  }

  async saveCatalogItemsBatch(itemsList) {
    if (!Array.isArray(itemsList)) return [];
    const results = [];
    for (let i = 0; i < itemsList.length; i++) {
      const it = itemsList[i];
      if (!it || !it.name || !it.name.trim()) continue;
      const finalSortOrder = typeof it.sort_order === 'number' ? it.sort_order : i + 1;
      const saved = await this.saveCatalogItem({
        ...it,
        sort_order: finalSortOrder,
      });
      results.push(saved);
    }
    return results;
  }

  async deleteCatalogItem(id) {
    const numId = Number(id);
    try {
      await db.query('DELETE FROM quotation_items_catalog WHERE id = ?', [numId]);
      return true;
    } catch (error) {
      console.warn('⚠️ [QuotationService Catalog DB Error - Deleting from Memory]:', error.message);
      const idx = memoryCatalogItems.findIndex((it) => it.id === numId);
      if (idx !== -1) {
        memoryCatalogItems.splice(idx, 1);
        return true;
      }
      throw error;
    }
  }
}

export const quotationService = new QuotationService();
export default quotationService;

