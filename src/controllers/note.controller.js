import { noteService } from '../services/note.service.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getNotes = asyncHandler(async (req, res) => {
  const notes = await noteService.getNotes();
  return ApiResponse.success(res, notes, 'Notes retrieved successfully');
});

export const createNote = asyncHandler(async (req, res) => {
  const note = await noteService.createNote({
    ...req.body,
    user: req.user,
  });
  return ApiResponse.created(res, note, 'Note saved successfully');
});

export const updateNote = asyncHandler(async (req, res) => {
  const note = await noteService.updateNote(req.params.id, req.body);
  return ApiResponse.success(res, note, 'Note updated successfully');
});

export const deleteNote = asyncHandler(async (req, res) => {
  const result = await noteService.deleteNote(req.params.id);
  return ApiResponse.success(res, result, 'Note deleted successfully');
});

