import { getTopicProgress } from "./storage.js";

export const PASS = 0.9, MIN_QUESTIONS = 10, REVISION_DAYS = 7;
const WAIT = REVISION_DAYS * 864e5;

// Passing streak of full-size tests; any later miss resets it. History is never edited.
export function mastery(topic, state) {
  const objectives = topic.objectives.every((_, i) => state.objectives?.[i]);
  let streak = [];
  for (const test of [...(state.attempts || [])].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))) {
    if (test.total >= MIN_QUESTIONS) streak = test.score / test.total >= PASS ? [...streak, test] : [];
  }
  const passes = Math.min(streak.length, 2);
  const due = passes === 2 ? new Date(Date.parse(streak[1].date) + WAIT) : null;
  const revision = streak.slice(2).some(test => Date.parse(test.date) >= due.getTime());
  return { objectives, passes, due, revision, met: objectives && revision };
}
export function getStatus(topic, state) {
  if (state.status === "learning") return "learning"; // your own "relearn" mark, until the next test
  if (mastery(topic, state).met) return "mastered";
  if (state.attempts?.length || state.status === "practising" || state.status === "mastered") return "practising";
  return state.objectives?.some(Boolean) ? "learning" : "not-started";
}
export function getSubjectStats(subject, progress) {
  const total = subject.topics.length;
  let mastered = 0, learning = 0, practising = 0, objectiveDone = 0, objectiveTotal = 0, tests = 0;
  for (const topic of subject.topics) {
    const state = getTopicProgress(progress, topic.id), status = getStatus(topic, state);
    if (status === "mastered") mastered++;
    if (status === "learning") learning++;
    if (status === "practising") practising++;
    objectiveTotal += topic.objectives.length;
    objectiveDone += topic.objectives.filter((_, i) => state.objectives?.[i]).length;
    tests += state.attempts?.length || 0;
  }
  const masteryRatio = total ? mastered / total : 0, coverageRatio = objectiveTotal ? objectiveDone / objectiveTotal : 0;
  return { total, mastered, learning, practising, started: mastered + learning + practising, tests, masteryRatio, coverageRatio, percent: Math.round(masteryRatio * 100), coverage: Math.round(coverageRatio * 100) };
}
// Each subject carries equal weight (25%), however many topics it has.
export function getOverallStats(subjects, progress) {
  const values = subjects.map(subject => getSubjectStats(subject, progress));
  const sum = key => values.reduce((n, item) => n + item[key], 0);
  const average = key => Math.round(sum(key) / (values.length || 1) * 100);
  return { total: sum("total"), mastered: sum("mastered"), active: sum("learning") + sum("practising"), tests: sum("tests") + progress.sessions.length, percent: average("masteryRatio"), coverage: average("coverageRatio") };
}
export function statusLabel(status) {
  return ({ "not-started": "Not started", learning: "Learning", practising: "Practising", mastered: "Mastered" })[status] || "Not started";
}
export function topicSearchText(topic) {
  return [topic.title, topic.section, ...topic.contents, ...topic.objectives].join(" ").toLowerCase();
}
