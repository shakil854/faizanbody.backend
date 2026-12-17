/**
 * Notes Model Definition
 * Persistent workshop notes & reminders
 */
export const NoteModel = {
  tableName: 'notes',
  columns: {
    id: 'INT AUTO_INCREMENT PRIMARY KEY',
    title: "VARCHAR(200) NOT NULL DEFAULT ''",
    content: 'LONGTEXT NOT NULL',
    color: "VARCHAR(30) DEFAULT 'default'",
    is_pinned: 'TINYINT(1) DEFAULT 0',
    created_by: 'INT NULL',
    created_by_name: 'VARCHAR(150) NULL',
    created_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    updated_at: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
  },
  indexes: [
    { name: 'idx_notes_pinned', column: 'is_pinned' },
    { name: 'idx_notes_created_by', column: 'created_by' },
  ],
  initialSeed: [],
};

export default NoteModel;

