/**
 * Stock & Inventory Model Definitions for Faizan Body Works
 * Supports Truck Body Building inventory:
 * - Categories (e.g. Steel Channels, Angles, Plates, Hardware, Paint, Timber, Lights, Consumables)
 * - Stock Items with quantities, UOM, low stock alert threshold, rack location
 * - Stock Transactions (Stock In / Stock Out / Adjustments audit log)
 *
 * ZERO DUMMY DATA RULE: initialSeed is strictly empty [].
 */

export const StockCategoryModel = {
  tableName: 'stock_categories',
  columns: {
    id: 'INT AUTO_INCREMENT PRIMARY KEY',
    name: 'VARCHAR(150) NOT NULL UNIQUE',
    created_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    updated_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
  },
  indexes: [
    { name: 'idx_stock_cat_name', column: 'name' },
  ],
  initialSeed: [],
};

export const StockItemModel = {
  tableName: 'stock_items',
  columns: {
    id: 'INT AUTO_INCREMENT PRIMARY KEY',
    name: 'VARCHAR(200) NOT NULL',
    category_id: 'INT NULL',
    category_name: 'VARCHAR(150) NOT NULL',
    unit: "VARCHAR(50) DEFAULT 'Pcs'",
    quantity: 'DECIMAL(12, 2) DEFAULT 0.00',
    min_alert_quantity: 'DECIMAL(12, 2) DEFAULT 0.00',
    unit_price: 'DECIMAL(12, 2) NULL',
    location: 'VARCHAR(150) NULL',
    notes: 'TEXT NULL',
    photo_url: 'VARCHAR(500) NULL',
    created_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    updated_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
  },
  indexes: [
    { name: 'idx_stock_item_name', column: 'name' },
    { name: 'idx_stock_item_category', column: 'category_name' },
    { name: 'idx_stock_item_cat_id', column: 'category_id' },
  ],
  initialSeed: [],
};

export const StockTransactionModel = {
  tableName: 'stock_transactions',
  columns: {
    id: 'INT AUTO_INCREMENT PRIMARY KEY',
    item_id: 'INT NOT NULL',
    type: "VARCHAR(50) NOT NULL COMMENT 'IN, OUT, ADJUSTMENT'",
    quantity: 'DECIMAL(12, 2) NOT NULL',
    previous_quantity: 'DECIMAL(12, 2) NOT NULL',
    new_quantity: 'DECIMAL(12, 2) NOT NULL',
    date: 'DATE NOT NULL',
    reference_note: 'VARCHAR(255) NULL',
    worker_id: 'INT NULL',
    worker_name: 'VARCHAR(150) NULL',
    order_id: 'INT NULL',
    order_no: 'VARCHAR(100) NULL',
    truck_chassis_no: 'VARCHAR(150) NULL',
    created_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    updated_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
  },
  indexes: [
    { name: 'idx_stock_tx_item', column: 'item_id' },
    { name: 'idx_stock_tx_date', column: 'date' },
    { name: 'idx_stock_tx_type', column: 'type' },
    { name: 'idx_stock_tx_worker', column: 'worker_id' },
    { name: 'idx_stock_tx_order', column: 'order_id' },
  ],
  initialSeed: [],
};

export const StockWorkerRatingModel = {
  tableName: 'stock_worker_ratings',
  columns: {
    id: 'INT AUTO_INCREMENT PRIMARY KEY',
    worker_id: 'INT NOT NULL UNIQUE',
    rating: 'TINYINT NOT NULL DEFAULT 5',
    note: 'VARCHAR(255) NULL',
    created_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    updated_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
  },
  indexes: [
    { name: 'idx_stock_worker_rating_worker', column: 'worker_id' },
  ],
  initialSeed: [],
};

export const StockDirectSellModel = {
  tableName: 'stock_direct_sells',
  columns: {
    id: 'INT AUTO_INCREMENT PRIMARY KEY',
    truck_account_id: 'INT NOT NULL',
    party_name: 'VARCHAR(255) NOT NULL',
    truck_no: 'VARCHAR(100) NULL',
    page_no: 'INT NULL',
    truck_entry_id: 'INT NULL',
    date: 'DATE NOT NULL',
    total_amount: 'DECIMAL(12, 2) NOT NULL DEFAULT 0.00',
    notes: 'VARCHAR(255) NULL',
    items_json: 'LONGTEXT NOT NULL',
    created_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    updated_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
  },
  indexes: [
    { name: 'idx_stock_ds_account', column: 'truck_account_id' },
    { name: 'idx_stock_ds_date', column: 'date' },
  ],
  initialSeed: [],
};

export default {
  StockCategoryModel,
  StockItemModel,
  StockTransactionModel,
  StockWorkerRatingModel,
  StockDirectSellModel,
};
