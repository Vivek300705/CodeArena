// Hidden tests and driver code must never reach players, only which languages can be judged.
// shortcut: Java is left out because its drivers can't compile (their imports land after the player's
// class and the runner starts `solution`, not `Main`). Offer it again once the executor handles both.
export const toPlayerProblem = ({ testcases: _tests, driverCode = [], ...problem }) => ({
  ...problem,
  languages: driverCode.map((d) => d.language).filter((l) => l !== "java"),
});

const normalize = (text) => (text || "").replace(/[^\S\n]+$/gm, "").trim();

/** A program can print its input as an "error", so on a hidden test players learn only how it ended. */
export const playerError = (testcase, details, ending = "it wrote to the error output") =>
  (testcase.isHidden ? `Failed on a hidden test: ${ending}` : details).substring(0, 1000);

/** Spaces at the end of a line are invisible to players, so they never decide a verdict. */
export const sameOutput = (actual, expected) => normalize(actual) === normalize(expected);
