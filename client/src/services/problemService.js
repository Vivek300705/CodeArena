import { api } from './api.js';

/**
 * Fetch all problems — GET /api/problems
 */
export const getProblems = async () => {
  const res = await api.get('/api/problems?limit=1000');
  return res.data.problems; // Array of problems is under 'problems' key
};

/**
 * Fetch how many problems exist — GET /api/problems
 */
export const getProblemCount = async () => {
  const res = await api.get('/api/problems?limit=1');
  return res.data.total;
};

/**
 * Fetch a single problem by its MongoDB _id — GET /api/problems/:id
 */
export const getProblemById = async (id) => {
  const res = await api.get(`/api/problems/${id}`);
  return res.data; // The problem object is sent directly
};

/**
 * Submit code for judging — POST /api/v1/submissions
 * Returns the submission object with _id for polling / socket updates
 */
export const submitCode = async ({ problemId, code, language }) => {
  const res = await api.post('/api/v1/submissions', { problemId, code, language });
  return res.data.data;
};

/**
 * Run code against visible example test cases — POST /api/v1/submissions/run
 * Returns synchronous results (no BullMQ queue)
 */
export const runCode = async ({ problemId, code, language }) => {
  const res = await api.post('/api/v1/submissions/run', { problemId, code, language });
  return res.data;
};

/**
 * Fetch all submissions for the logged-in user — GET /api/v1/submissions
 */
export const getSubmissions = async () => {
  const res = await api.get('/api/v1/submissions');
  return res.data.data;
};

/**
 * Fetch a single submission by its ID — GET /api/v1/submissions/:id
 */
export const getSubmissionById = async (id) => {
  const res = await api.get(`/api/v1/submissions/${id}`);
  return res.data.data;
};

/**
 * ADMIN: Create a new problem
 * POST /api/problems
 */
export const createProblem = async (problemData) => {
  const res = await api.post('/api/problems', problemData);
  return res.data;
};

/**
 * ADMIN: Fetch a problem with its hidden tests
 * GET /api/problems/:id/full
 */
export const getFullProblem = async (id) => {
  const res = await api.get(`/api/problems/${id}/full`);
  return res.data;
};

/**
 * ADMIN: Update an existing problem
 * PUT /api/problems/:id
 */
export const updateProblem = async (id, problemData) => {
  const res = await api.put(`/api/problems/${id}`, problemData);
  return res.data;
};

/**
 * ADMIN: Delete a problem
 * DELETE /api/problems/:id
 */
export const deleteProblem = async (id) => {
  const res = await api.delete(`/api/problems/${id}`);
  return res.data;
};
