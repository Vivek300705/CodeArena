import Problem from "../models/Problem.model.js";
import {
  getCache,
  setCache,
  deleteCache,
  deleteCacheByPattern,
} from "../services/cache.service.js";
import { toPlayerProblem } from "../utils/judge.js";

const PROBLEM_TTL = 3600; // 1 hour
const LIST_TTL = 300;     // 5 minutes for paginated lists

// Hidden tests and driver code must never reach players. The keys are versioned because older
// cached copies (and the benchmark's `problem:<id>` entry) hold the full document.
const PRIVATE_FIELDS = "-testcases -driverCode";
const PLAYER_FIELDS = "-testcases -driverCode.code";
const problemKey = (id) => `problem:public:v2:${id}`;
const slugKey = (slug) => `problem:public:v2:slug:${slug}`;
const listKey = (query) => `problems:list:v2:${JSON.stringify(query)}`;

export const createProblem = async (req, res, next) => {
  try {
    const problem = await Problem.create({
      ...req.body,
      createdBy: req.user.userId,
    });

    // Bust any cached problem lists
    await deleteCacheByPattern("problems:list:*");

    res.status(201).json(problem);
  } catch (error) {
    next(error);
  }
};

export const getProblems = async (req, res, next) => {
  try {
    const { difficulty, tags } = req.query;
    // Bounded, so one request can't ask for everything or fill the cache with odd keys.
    const clamp = (value, fallback, max) => Math.min(Math.max(Math.trunc(Number(value)) || fallback, 1), max);
    const page = clamp(req.query.page, 1, 10000);
    const limit = clamp(req.query.limit, 10, 1000); // the site build asks for 1000
    const full = req.query.full === "true"; // the site build reads every problem's text in one request
    const cacheKey = listKey({ difficulty, tags, page, limit, full });

    const cached = await getCache(cacheKey);
    if (cached) return res.json(cached);

    const filter = { isDeleted: false };
    if (difficulty) filter.difficulty = difficulty;
    if (tags) filter.tags = { $in: String(tags).split(",") };

    const skip = (page - 1) * limit;

    const [problems, total] = await Promise.all([
      Problem.find(filter)
        .select(`${PRIVATE_FIELDS} -boilerplates${full ? "" : " -examples -description"}`)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Problem.countDocuments(filter),
    ]);

    const result = { total, page, limit, problems };
    await setCache(cacheKey, result, LIST_TTL);

    res.json(result);
  } catch (error) {
    next(error);
  }
};

export const getProblemById = async (req, res, next) => {
  try {
    const cacheKey = problemKey(req.params.id);
    const cached = await getCache(cacheKey);
    if (cached) return res.json(cached);

    const found = await Problem.findOne({
      _id: req.params.id,
      isDeleted: false,
    }).select(PLAYER_FIELDS).lean();

    if (!found) {
      return res.status(404).json({ message: "Problem not found" });
    }

    const problem = toPlayerProblem(found);
    await setCache(cacheKey, problem, PROBLEM_TTL);
    res.json(problem);
  } catch (error) {
    next(error);
  }
};

// The admin editor saves whole lists back, so it must start from the hidden tests too.
export const getFullProblem = async (req, res, next) => {
  try {
    const problem = await Problem.findOne({ _id: req.params.id, isDeleted: false });
    if (!problem) return res.status(404).json({ message: "Problem not found" });
    res.json(problem);
  } catch (error) {
    next(error);
  }
};

export const updateProblem = async (req, res, next) => {
  try {
    const problem = await Problem.findById(req.params.id);

    if (!problem) {
      return res.status(404).json({ message: "Problem not found" });
    }

    const oldSlug = problem.slug;
    Object.assign(problem, req.body);
    await problem.save();

    // Invalidate caches
    await Promise.all([
      deleteCache(problemKey(req.params.id)),
      deleteCache(slugKey(oldSlug)),
      deleteCacheByPattern("problems:list:*"),
    ]);

    res.json(problem);
  } catch (error) {
    next(error);
  }
};

export const deleteProblem = async (req, res, next) => {
  try {
    const problem = await Problem.findById(req.params.id);

    if (!problem) {
      return res.status(404).json({ message: "Problem not found" });
    }

    problem.isDeleted = true;
    await problem.save();

    // Invalidate caches
    await Promise.all([
      deleteCache(problemKey(req.params.id)),
      deleteCache(slugKey(problem.slug)),
      deleteCacheByPattern("problems:list:*"),
    ]);

    res.json({ message: "Problem deleted successfully" });
  } catch (error) {
    next(error);
  }
};

export const getProblemBySlug = async (req, res, next) => {
  try {
    const cacheKey = slugKey(req.params.slug);
    const cached = await getCache(cacheKey);
    if (cached) return res.json(cached);

    const found = await Problem.findOne({
      slug: req.params.slug,
      isDeleted: false,
    }).select(PLAYER_FIELDS).lean();

    if (!found) {
      return res.status(404).json({ message: "Problem not found" });
    }

    const problem = toPlayerProblem(found);

    await setCache(cacheKey, problem, PROBLEM_TTL);
    res.json(problem);
  } catch (error) {
    next(error);
  }
};