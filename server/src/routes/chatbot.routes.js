import express from 'express';
import { handleChat } from '../controllers/chatbot.controller.js';
import auth from '../middleware/auth.js';
import { chatRateLimit } from '../middleware/authRateLimit.js';

const router = express.Router();

// Route for handling chatbot messages
router.post('/', auth, chatRateLimit, handleChat);

export default router;
