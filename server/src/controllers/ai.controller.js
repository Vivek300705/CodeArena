import { GoogleGenAI } from '@google/genai';
import logger from '../config/logger.js';

export const generateProblem = async (req, res) => {
  try {
    const { topic, difficulty = 'medium', additionalInstructions = '' } = req.body;

    if (!topic) {
      return res.status(400).json({ error: 'Topic is required to generate a problem.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not set.' });
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

    const systemInstruction = `You are an expert competitive programming problem setter. 
Your task is to generate a fully structured algorithmic problem based on the user's topic and difficulty.
You MUST output ONLY valid JSON matching the following schema. Do NOT include markdown code blocks, backticks, or any other text outside the JSON.

{
  "title": "String",
  "description": "String (Markdown formatted problem description, including constraints and problem statement)",
  "difficulty": "String (one of: easy, medium, hard)",
  "tags": ["String"],
  "testcases": [
    { "input": "String", "output": "String", "isHidden": Boolean }
  ],
  "boilerplates": [
    { "language": "String (e.g., python, javascript, cpp, java)", "code": "String (starter code for user)" }
  ],
  "driverCode": [
    { "language": "String", "code": "String (hidden wrapper code that parses stdin, calls the user's function, and prints output to stdout)" }
  ],
  "examples": [
    { "input": "String", "output": "String", "explanation": "String" }
  ],
  "timeLimit": Number (usually 1000 to 2000 ms),
  "memoryLimit": Number (usually 256 MB)
}

Guidelines:
- Generate 2-3 examples with clear explanations.
- Generate at least 5 testcases. Make 2-3 of them hidden (isHidden: true).
- Provide boilerplate and driver code for at least Python, JavaScript, and C++.
- Ensure the driver code correctly handles the exact input format and prints the expected output format.
`;

    const prompt = `Generate a ${difficulty} difficulty problem about: ${topic}. ${additionalInstructions}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        { role: 'user', parts: [{ text: prompt }] }
      ],
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: 'application/json'
      }
    });

    const resultText = response.text;
    const problemJson = JSON.parse(resultText);

    return res.status(200).json(problemJson);
  } catch (error) {
    logger.error({ err: error }, 'Error generating problem via AI');
    return res.status(500).json({ error: error.message || 'Failed to generate problem' });
  }
};
