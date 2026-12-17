import { Router } from 'express';
import {
  getNotes,
  createNote,
  updateNote,
  deleteNote,
} from '../controllers/note.controller.js';
import { verifyToken, requirePermission } from '../middlewares/auth.middleware.js';

const router = Router();

router.route('/notes')
  .get(verifyToken, requirePermission('notes:view'), getNotes)
  .post(verifyToken, requirePermission('notes:create'), createNote);

router.route('/notes/:id')
  .put(verifyToken, requirePermission('notes:edit'), updateNote)
  .delete(verifyToken, requirePermission('notes:delete'), deleteNote);

export default router;

