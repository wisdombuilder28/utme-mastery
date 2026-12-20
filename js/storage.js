const STORAGE_KEY = "utme-mastery-progress-v1";
const STATUSES = ["not-started", "learning", "practising", "mastered"];
const emptyProgress = () => ({ version: 1, topics: {}, sessions: [], updatedAt: new Date().toISOString() });
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
function check(ok) { if (!ok) throw new Error("Not a valid UTME Mastery backup. Your progress was not changed."); }

function cleanResult(item) {
  check(isObject(item) && Number.isInteger(item.score) && Number.isInteger(item.total) && item.total >= 1 && item.score >= 0 && item.score <= item.total && !Number.isNaN(Date.parse(item.date)));
  return { ...item, percent: Math.round(item.score / item.total * 100) };
}
function clean(data) {
  check(isObject(data) && data.version === 1 && isObject(data.topics));
  const topics = {};
  for (const [id, t] of Object.entries(data.topics)) {
    check(isObject(t) && (t.objectives === undefined || Array.isArray(t.objectives)) && (t.attempts === undefined || Array.isArray(t.attempts)));
    check((t.notes === undefined || typeof t.notes === "string") && (t.status === undefined || STATUSES.includes(t.status)));
    topics[id] = { status: "not-started", notes: "", lastStudied: null, ...t, objectives: (t.objectives || []).map(Boolean), attempts: (t.attempts || []).map(cleanResult) };
  }
  check(data.sessions === undefined || Array.isArray(data.sessions));
  return { ...data, topics, sessions: (data.sessions || []).map(cleanResult) };
}

export function loadProgress() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    return raw ? clean(JSON.parse(raw)) : emptyProgress();
  } catch (error) {
    console.warn("Could not read saved progress:", error);
    if (raw) {
      try { localStorage.setItem(`${STORAGE_KEY}-recovery-${Date.now()}`, raw); } catch {}
      alert("Saved progress could not be read. A recovery copy was kept. Restore your latest backup.");
    }
    return emptyProgress();
  }
}
export function saveProgress(progress) {
  progress.updatedAt = new Date().toISOString();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); return true; }
  catch (error) { console.error(error); alert("Could not save. Storage may be full or blocked. Tap Backup now."); return false; }
}
export function getTopicProgress(progress, topicId) {
  return progress.topics[topicId] || { status: "not-started", objectives: [], notes: "", attempts: [], lastStudied: null };
}
export function updateTopicProgress(progress, topicId, patch) {
  progress.topics[topicId] = { ...getTopicProgress(progress, topicId), ...patch, lastStudied: new Date().toISOString() };
  saveProgress(progress);
}
export function recordAttempt(progress, topicId, score, total, source, quizId) {
  const current = getTopicProgress(progress, topicId);
  if (quizId && current.attempts.some(item => item.quizId === quizId)) return false;
  const result = { score, total, percent: Math.round(score / total * 100), date: new Date().toISOString(), source, ...(quizId && { quizId }) };
  updateTopicProgress(progress, topicId, { attempts: [...current.attempts, result], status: current.status === "mastered" ? "mastered" : "practising" });
  return true;
}
export function recordSession(progress, session) {
  if (progress.sessions.some(item => item.id === session.id)) return;
  progress.sessions.push({ ...session, percent: Math.round(session.score / session.total * 100), date: new Date().toISOString() });
  saveProgress(progress);
}
export function exportProgress(progress) {
  return JSON.stringify({ app: "UTME Mastery", exportedAt: new Date().toISOString(), progress }, null, 2);
}
export function readBackup(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { check(false); }
  return clean(parsed?.progress ?? parsed);
}
export function importProgress(data, current) {
  localStorage.setItem(`${STORAGE_KEY}-before-restore`, JSON.stringify(current));
  check(saveProgress(data));
  return data;
}

export const SYLLABUS = "official-2027-v1";
// The syllabus now uses the official JAMB objectives. Old ticks referred to a shortened list, so they are set aside (kept as legacyObjectives), never guessed.
export function migrateSyllabus(progress) {
  if (progress.syllabus === SYLLABUS) return false;
  let moved = false;
  for (const topic of Object.values(progress.topics)) {
    if (topic.objectives?.some(Boolean)) { topic.legacyObjectives = topic.objectives; topic.objectives = []; moved = true; }
  }
  progress.syllabus = SYLLABUS;
  return moved;
}
