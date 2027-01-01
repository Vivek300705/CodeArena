// The API calls JavaScript "node".
const apiName = (id) => (id === 'javascript' ? 'node' : id);

/** Languages the judge can run for this problem. One without judge code accepts any full program. */
export const judgedLanguages = (all, problem) =>
  problem?.languages?.length ? all.filter((l) => problem.languages.includes(apiName(l.id))) : all;

export const starterCode = (problem, id) =>
  problem?.boilerplates?.find((b) => b.language === apiName(id) || b.language === id)?.code;
