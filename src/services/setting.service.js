import db from '../config/db.js';
import bcrypt from 'bcryptjs';

export const settingService = {
  /**
   * Retrieve a setting by its unique key
   */
  async getSetting(key, defaultValue = null) {
    try {
      const [rows] = await db.query(
        'SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1',
        [key]
      );
      if (!rows || rows.length === 0) return defaultValue;
      try {
        return JSON.parse(rows[0].setting_value);
      } catch {
        return rows[0].setting_value;
      }
    } catch (err) {
      console.warn(`[SettingService] Error reading setting ${key}:`, err.message);
      return defaultValue;
    }
  },

  /**
   * Save or update a setting by key
   */
  async setSetting(key, value, description = null) {
    const strVal = typeof value === 'object' ? JSON.stringify(value) : String(value);
    await db.query(
      `INSERT INTO app_settings (setting_key, setting_value, description)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), description = VALUES(description), updated_at = CURRENT_TIMESTAMP`,
      [key, strVal, description]
    );
    return value;
  },

  /**
   * Get order badge color alert threshold settings
   */
  async getOrderBadgeSettings() {
    const defaultSettings = {
      redThreshold: 2,
      greenThreshold: 5,
      blueThreshold: 6,
      countType: 'in_progress', // 'in_progress' | 'incoming' | 'total'
    };
    const saved = await this.getSetting('order_badge_settings', defaultSettings);
    return {
      redThreshold: Number.isFinite(Number(saved?.redThreshold)) ? Number(saved.redThreshold) : 2,
      greenThreshold: Number.isFinite(Number(saved?.greenThreshold)) ? Number(saved.greenThreshold) : 5,
      blueThreshold: Number.isFinite(Number(saved?.blueThreshold)) ? Number(saved.blueThreshold) : 6,
      countType: ['total', 'incoming', 'in_progress'].includes(saved?.countType)
        ? saved.countType
        : 'in_progress',
    };
  },

  /**
   * Save order badge color alert threshold settings
   */
  async saveOrderBadgeSettings(settings) {
    const cleanSettings = {
      redThreshold: Math.max(0, parseInt(settings?.redThreshold, 10) || 0),
      greenThreshold: Math.max(0, parseInt(settings?.greenThreshold, 10) || 0),
      blueThreshold: Math.max(0, parseInt(settings?.blueThreshold, 10) || 0),
      countType: ['total', 'incoming', 'in_progress'].includes(settings?.countType)
        ? settings.countType
        : 'in_progress',
    };
    await this.setSetting(
      'order_badge_settings',
      cleanSettings,
      'Threshold rules for Orders Alert color badge'
    );
    return cleanSettings;
  },

  /**
   * Get custom order dropdown options
   */
  async getOrderDropdownOptions() {
    const saved = await this.getSetting('order_dropdown_options', {});
    return typeof saved === 'object' && saved !== null && !Array.isArray(saved) ? saved : {};
  },

  /**
   * Save custom order dropdown options
   */
  async saveOrderDropdownOptions(options) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('Options must be an object with field keys mapped to option arrays');
    }

    const cleaned = {};
    for (const [key, list] of Object.entries(options)) {
      if (Array.isArray(list)) {
        cleaned[key] = list
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean);
      }
    }

    await this.setSetting(
      'order_dropdown_options',
      cleaned,
      'Custom options for work order dropdown fields'
    );
    return cleaned;
  },

  /**
   * Get Calculator Lock status for a specific user (if configured) or global fallback.
   * Never exposes the PIN hash.
   */
  async getCalculatorLockStatus({ userId = null } = {}) {
    if (userId) {
      try {
        const [rows] = await db.query(
          'SELECT calc_lock_enabled, calc_lock_pin_hash FROM users WHERE id = ? LIMIT 1',
          [Number(userId)]
        );
        if (rows && rows.length > 0) {
          const u = rows[0];
          const hasUserConfig = u.calc_lock_enabled !== null && u.calc_lock_enabled !== undefined;
          if (hasUserConfig || u.calc_lock_pin_hash) {
            const hasPin = Boolean(u.calc_lock_pin_hash);
            const enabled = Boolean(Number(u.calc_lock_enabled) === 1 && hasPin);
            return { enabled, hasPin, scope: 'user', userId: Number(userId) };
          }
        }
      } catch (err) {
        console.warn('⚠️ [CalculatorLock user lookup warning]:', err.message);
      }
    }

    const saved = await this.getSetting('calculator_lock_settings', null);
    const enabled = Boolean(saved?.enabled && saved?.pinHash);
    const hasPin = Boolean(saved?.pinHash);
    return { enabled, hasPin, scope: 'global', userId: null };
  },

  /**
   * Save Calculator Lock settings for a specific user (userId) or globally (userId = null)
   */
  async saveCalculatorLockSettings({ enabled, pin, userId = null }) {
    const cleanPin = pin !== undefined && pin !== null ? String(pin).trim() : '';
    let newPinHash = null;

    if (cleanPin !== '') {
      if (cleanPin.length < 3 || cleanPin.length > 20) {
        throw new Error('Secret calculator code must be between 3 and 20 characters');
      }
      newPinHash = await bcrypt.hash(cleanPin, 10);
    }

    if (userId) {
      const numUserId = Number(userId);
      const [rows] = await db.query(
        'SELECT id, calc_lock_pin_hash FROM users WHERE id = ? LIMIT 1',
        [numUserId]
      );
      if (!rows || rows.length === 0) {
        throw new Error('User not found');
      }
      const pinHash = newPinHash || rows[0].calc_lock_pin_hash || null;
      const nextEnabled = Boolean(enabled);
      if (nextEnabled && !pinHash) {
        throw new Error('Please set a secret calculator code before enabling Calculator Lock');
      }

      await db.query(
        'UPDATE users SET calc_lock_enabled = ?, calc_lock_pin_hash = ? WHERE id = ?',
        [nextEnabled ? 1 : 0, pinHash, numUserId]
      );

      return {
        enabled: nextEnabled,
        hasPin: Boolean(pinHash),
        scope: 'user',
        userId: numUserId,
      };
    }

    const existing = await this.getSetting('calculator_lock_settings', {});
    const pinHash = newPinHash || existing?.pinHash || null;

    const nextEnabled = Boolean(enabled);
    if (nextEnabled && !pinHash) {
      throw new Error('Please set a secret calculator code before enabling Calculator Lock');
    }

    await this.setSetting(
      'calculator_lock_settings',
      { enabled: nextEnabled, pinHash },
      'Global GST Calculator disguised app lock configuration'
    );

    return {
      enabled: nextEnabled,
      hasPin: Boolean(pinHash),
      scope: 'global',
      userId: null,
    };
  },

  /**
   * Verify entered calculator PIN against user's hash (if configured) or global hash
   */
  async verifyCalculatorPin(pin, { userId = null } = {}) {
    const cleanPin = String(pin ?? '').trim();

    if (userId) {
      try {
        const [rows] = await db.query(
          'SELECT calc_lock_enabled, calc_lock_pin_hash FROM users WHERE id = ? LIMIT 1',
          [Number(userId)]
        );
        if (rows && rows.length > 0) {
          const u = rows[0];
          const hasUserConfig = u.calc_lock_enabled !== null && u.calc_lock_enabled !== undefined;
          if (hasUserConfig || u.calc_lock_pin_hash) {
            if (Number(u.calc_lock_enabled) !== 1 || !u.calc_lock_pin_hash) {
              return { valid: false, enabled: false };
            }
            if (!cleanPin) {
              return { valid: false, enabled: true };
            }
            const isMatch = await bcrypt.compare(cleanPin, u.calc_lock_pin_hash);
            return { valid: isMatch, enabled: true };
          }
        }
      } catch (err) {
        console.warn('⚠️ [CalculatorLock user verify warning]:', err.message);
      }
    }

    const saved = await this.getSetting('calculator_lock_settings', null);
    if (!saved?.enabled || !saved?.pinHash) {
      return { valid: false, enabled: Boolean(saved?.enabled) };
    }

    if (!cleanPin) {
      return { valid: false, enabled: true };
    }

    const isMatch = await bcrypt.compare(cleanPin, saved.pinHash);
    return { valid: isMatch, enabled: true };
  },
};

export default settingService;
