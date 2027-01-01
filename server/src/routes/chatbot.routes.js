import express from 'express';
import { handleChat } from '../controllers/chatbot.controller.js';
import auth from '../middleware/auth.js';

const router = express.Router();

// Route for handling chatbot messages
router.post('/', auth, handleChat);

export default router;
