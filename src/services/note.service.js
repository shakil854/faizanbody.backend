import db from '../config/db.js';
import { ApiError } from '../utils/apiError.js';

export const noteService = {
  async getNotes() {
    const [rows] = await db.query(
      `SELECT id, title, content, color, is_pinned, created_by, created_by_name, created_at, updated_at
       FROM notes
       ORDER BY is_pinned DESC, updated_at DESC, id DESC`
    );
    return rows.map((r) => ({
      ...r,
      is_pinned: Boolean(r.is_pinned),
    }));
  },

  async createNote({ title = '', content, color = 'default', is_pinned = false, user = null }) {
    const cleanContent = String(content ?? '').trim();
    if (!cleanContent) {
      throw ApiError.badRequest('Note content is required');
    }

    const cleanTitle = String(title ?? '').trim();
    const cleanColor = String(color || 'default').trim();
    const pinnedFlag = is_pinned ? 1 : 0;

    const [result] = await db.query(
      `INSERT INTO notes (title, content, color, is_pinned, created_by, created_by_name)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [cleanTitle, cleanContent, cleanColor, pinnedFlag, user?.id || null, user?.name || null]
    );

    const [rows] = await db.query(
      `SELECT id, title, content, color, is_pinned, created_by, created_by_name, created_at, updated_at
       FROM notes WHERE id = ? LIMIT 1`,
      [result.insertId]
    );

    const note = rows[0];
    return { ...note, is_pinned: Boolean(note.is_pinned) };
  },

  async updateNote(id, { title, content, color, is_pinned }) {
    const [existingRows] = await db.query('SELECT * FROM notes WHERE id = ? LIMIT 1', [id]);
    if (!existingRows || existingRows.length === 0) {
      throw ApiError.notFound('Note not found');
    }
    const existing = existingRows[0];

    const nextTitle = title !== undefined ? String(title).trim() : existing.title;
    const nextContent = content !== undefined ? String(content).trim() : existing.content;
    if (!nextContent) {
      throw ApiError.badRequest('Note content cannot be empty');
    }
    const nextColor = color !== undefined ? String(color || 'default').trim() : existing.color;
    const nextPinned = is_pinned !== undefined ? (is_pinned ? 1 : 0) : existing.is_pinned;

    await db.query(
      `UPDATE notes SET title = ?, content = ?, color = ?, is_pinned = ? WHERE id = ?`,
      [nextTitle, nextContent, nextColor, nextPinned, id]
    );

    const [rows] = await db.query(
      `SELECT id, title, content, color, is_pinned, created_by, created_by_name, created_at, updated_at
       FROM notes WHERE id = ? LIMIT 1`,
      [id]
    );

    const note = rows[0];
    return { ...note, is_pinned: Boolean(note.is_pinned) };
  },

  async deleteNote(id) {
    const [result] = await db.query('DELETE FROM notes WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      throw ApiError.notFound('Note not found');
    }
    return { id: Number(id) };
  },
};

export default noteService;

