/**
 * User Model Definition
 * Stores authentication, roles ('admin', 'user'), and email OTP credentials.
 */
export const UserModel = {
  tableName: 'users',
  columns: {
    id: 'INT AUTO_INCREMENT PRIMARY KEY',
    name: 'VARCHAR(150) NOT NULL',
    email: 'VARCHAR(191) NOT NULL UNIQUE',
    mobile: 'VARCHAR(20) NULL',
    password: 'VARCHAR(255) NOT NULL',
    role: "ENUM('admin', 'user') NOT NULL DEFAULT 'user'",
    permissions: 'LONGTEXT NULL',
    is_active: 'TINYINT(1) NOT NULL DEFAULT 1',
    reset_otp: 'VARCHAR(10) NULL',
    otp_expires_at: 'DATETIME NULL',
    login_otp: 'VARCHAR(10) NULL',
    login_otp_expires_at: 'DATETIME NULL',
    calc_lock_enabled: 'TINYINT(1) NULL DEFAULT NULL',
    calc_lock_pin_hash: 'VARCHAR(255) NULL',
    created_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    updated_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
  },
  indexes: [
    { name: 'idx_users_email', column: 'email' },
    { name: 'idx_users_mobile', column: 'mobile' },
    { name: 'idx_users_role', column: 'role' },
  ],
  initialSeed: [],
};

export default UserModel;
