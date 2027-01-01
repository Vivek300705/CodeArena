// In-memory stand-ins for MongoDB and Redis, covering only the calls the duel code makes.
import redisClient from "../src/config/redis.js";
import Duel from "../src/models/Duel.model.js";
import Problem from "../src/models/Problem.model.js";
import User from "../src/models/User.model.js";

export const users = ["a", "b", "c"].map((c) => ({ _id: c.repeat(24), username: `player_${c}`, elo: 1200 }));
export const problems = ["easy", "medium", "hard"].map((difficulty, i) => ({
  _id: String(i + 1).repeat(24), title: `${difficulty} problem`, difficulty, description: `Solve the ${difficulty} one.`,
  examples: [], tags: [], boilerplates: [{ language: "node", code: `// starter for ${difficulty}\n` }],
}));
export const duels = new Map();

const byId = (list, id) => list.find((x) => x._id === String(id)) ?? null;

const matches = (duel, filter) => Object.entries(filter).every(([key, want]) => {
  if (key === "_id") return duel._id === String(want);
  if (key === "players.1") return Boolean(duel.players[1]) === want.$exists;
  if (key === "players.user") return duel.players.some((p) => (want.$in ?? [want]).includes(p.user));
  if (key === "startTime") return duel.startTime <= want.$lte;
  return want?.$in ? want.$in.includes(duel[key]) : duel[key] === want;
});

const query = (value) => ({
  populate(path) {
    const fill = (d) => d && {
      ...d,
      players: d.players.map((p) => (path === "players.user" ? { ...p, user: byId(users, p.user) } : p)),
      problems: d.problems.map((p) => (path === "problems.problem" ? { problem: byId(problems, p.problem) } : p)),
      winner: path === "winner" ? byId(users, d.winner) : d.winner,
    };
    return query(Array.isArray(value) ? value.map(fill) : fill(value));
  },
  select() { return this; },
  sort() { return this; },
  limit() { return this; },
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
});

const apply = (duel, { $push, $set, ...fields }) => {
  Object.assign(duel, fields);
  if ($push?.players) duel.players.push({ score: 0, ratingChange: 0, ...$push.players });
};

export function addDuel(creator) {
  const _id = (duels.size + 10).toString(16).padStart(24, "0");
  const duel = {
    _id, status: "pending", winner: null,
    players: [{ user: creator, score: 0, ratingChange: 0 }],
    problems: problems.map((p) => ({ problem: p._id })),
    save: async () => {},
    toObject() { return { ...this }; },
  };
  duels.set(_id, duel);
  return _id;
}

export function installFakes() {
  const all = (filter) => [...duels.values()].filter((d) => matches(d, filter));
  Duel.findById = (id) => query(duels.get(String(id)) ?? null);
  Duel.find = (filter) => query(all(filter));
  Duel.findOne = (filter) => query(all(filter)[0] ?? null);
  Duel.findOneAndUpdate = (filter, update) => {
    const duel = all(filter)[0];
    if (duel) apply(duel, update);
    return query(duel ?? null);
  };
  Duel.findByIdAndUpdate = (id) => query(duels.get(String(id)));
  Duel.updateOne = async (filter, update) => {
    const duel = all(filter)[0];
    if (duel) apply(duel, update);
    return { modifiedCount: duel ? 1 : 0 };
  };
  Problem.findById = async (id) => byId(problems, id);
  User.findById = async (id) => byId(users, id);
  User.findByIdAndUpdate = async (id, { $inc }) => { byId(users, id).elo += $inc.elo; };

  const hashes = {};
  const keys = {};
  redisClient.hSet = async (key, field, value) =>
    Object.assign((hashes[key] ??= {}), typeof field === "object"
      ? Object.fromEntries(Object.entries(field).map(([k, v]) => [k, String(v)]))
      : { [field]: String(value) });
  redisClient.hSetNX = async (key, field, value) => {
    if (hashes[key]?.[field] !== undefined) return 0;
    (hashes[key] ??= {})[field] = value;
    return 1;
  };
  redisClient.hIncrBy = async (key, field, by) => {
    const next = Number(hashes[key]?.[field] ?? 0) + by;
    (hashes[key] ??= {})[field] = String(next);
    return next;
  };
  redisClient.hGetAll = async (key) => ({ ...hashes[key] });
  redisClient.set = async (key, value) => { keys[key] = value; };
  redisClient.get = async (key) => keys[key] ?? null;
  redisClient.del = async (key) => { delete keys[key]; };
  redisClient.expire = async () => 1;
}
