import express from "express";
import { generateProblem } from "../controllers/ai.controller.js";
import auth from "../middleware/auth.js";
import { adminOnly } from "../middleware/admin.js";

const router = express.Router();

/**
 * @swagger
 * /api/ai/generate-problem:
 *   post:
 *     summary: Generate a problem using Gemini (admin only)
 *     tags: [AI]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               topic:
 *                 type: string
 *               difficulty:
 *                 type: string
 *               additionalInstructions:
 *                 type: string
 *     responses:
 *       200:
 *         description: Generated problem JSON
 */
router.post("/generate-problem", auth, adminOnly, generateProblem);

export default router;
