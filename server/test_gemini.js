import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
dotenv.config();

async function run() {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    
    const contents = [{
      role: 'user',
      parts: [{ text: 'Hello' }]
    }];

    const systemInstruction = 'You are an AI.';
    const searchProblemsTool = {
      name: 'searchProblems',
      description: 'Search for problems on the CodeArena platform by keyword, tag, or difficulty. Use this when the user asks about finding problems, topics, or wants to know what problems are available.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: {
            type: 'STRING',
            description: 'Search keyword to match against problem titles and tags (e.g. "array", "two sum", "dynamic programming"). Leave empty to browse all.',
          },
          difficulty: {
            type: 'STRING',
            description: 'Filter by difficulty level: "easy", "medium", or "hard". Leave empty for all difficulties.',
            enum: ['easy', 'medium', 'hard'],
          },
          tag: {
            type: 'STRING',
            description: 'Filter by a specific tag (e.g. "Array", "String", "Graph"). Leave empty for all tags.',
          },
        },
      },
    };

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: contents,
      config: {
        systemInstruction: systemInstruction,
        tools: [{
          functionDeclarations: [searchProblemsTool],
        }],
      }
    });

    console.log('Success:', response.text);
  } catch (err) {
    console.error('Error details:');
    console.error(err);
    if (err.statusDetails) console.error('Status details:', err.statusDetails);
  }
}

run();
