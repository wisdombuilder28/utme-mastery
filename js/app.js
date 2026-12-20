import { loadProgress, saveProgress, getTopicProgress, updateTopicProgress, recordAttempt, recordSession, exportProgress, readBackup, importProgress, migrateSyllabus } from "./storage.js";
import { canRecord, startRecording, saveClip, deleteClip, allClips } from "./voice.js";
import { getSubjectStats, getOverallStats, statusLabel, topicSearchText, getStatus, mastery, MIN_QUESTIONS, REVISION_DAYS } from "./tracker.js";

const SUBJECT_IDS = ["english", "mathematics", "physics", "chemistry"];
const SUBJECT_COLORS = { english: "#75e0c0", mathematics: "#b4a2ff", physics: "#49c4ed", chemistry: "#f3bd68" };
const ICONS = {
  physics: '<circle cx="12" cy="12" r="1.5"/><ellipse cx="12" cy="12" rx="9" ry="3.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)"/>',
  mathematics: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7h7M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>',
  chemistry: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9"/>',
  english: '<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>'
};
const EXAM_QUESTIONS = { english: 60, mathematics: 40, physics: 40, chemistry: 40 };
const views = ["dashboard", "subject", "topic", "quiz", "practice", "notes"];
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

let subjects = {};
let questionBank = [];
let progress = loadProgress();
let currentSubjectId = null;
let currentTopicId = null;
let currentQuizQuestions = [];
let activeQuizTopicId = null;
let quizAnswers = {};
let quizSubmitted = false;
let quizId = "", quizSubject = null, quizRetry = false;

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function showToast(message) {
  const toast = $("#toast"); toast.textContent = message; toast.classList.add("show");
  clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove("show"), 2300);
}
function showView(name) {
  if (recording && name !== "topic") stopRecording();
  views.forEach(view => $(`#${view}-view`).classList.toggle("hidden", view !== name));
  $$(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.nav === (["practice", "notes"].includes(name) ? name : "dashboard")));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function getSubject(id) { return subjects[id]; }
function getTopic(subjectId, topicId) { return getSubject(subjectId)?.topics.find(topic => topic.id === topicId); }

// ---- Notes tab and voice notes
let notesTopic = null, recording = null, recTimer = null, clipUrls = [], hasClips = false;
const clipCache = new Map(), fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
};
function voiceProblem() {
  if (!window.isSecureContext) return `Chrome blocks the microphone on this address (${location.origin}) because it is not secure. Open the app from https:// or localhost, or use the two buttons below, which work on any address.`;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return "This browser cannot record audio directly. Open the app in Chrome, or use the two buttons below.";
  if (/; wv\)/.test(navigator.userAgent)) return "You seem to be inside an app's built-in browser, which often blocks the microphone. If Record fails, open this same address in Chrome, or use the two buttons below.";
  return "";
}
function setVoiceHelp(text) { $("#voice-help").textContent = text || "Explain the topic out loud or read your key points, then listen back any time. Voice notes stay on this phone and are not inside the backup file, so use Download in the ⋮ menu to keep a copy."; }
function recLabel() { $("#rec-label").textContent = recording ? "Stop and save" : hasClips ? "Record another voice note" : "Record a voice note"; }
function renderNotesPanel() {
  const subject = getSubject(currentSubjectId), topic = getTopic(currentSubjectId, currentTopicId);
  if (notesTopic !== currentTopicId) { notesTopic = currentTopicId; $("#topic-notes").value = getTopicProgress(progress, currentTopicId).notes || ""; renderVoice(); }
  const at = subject.topics.indexOf(topic), prev = subject.topics[at - 1], next = subject.topics[at + 1];
  $("#topic-nav").innerHTML = `${prev ? `<button type="button" class="secondary-button" data-open-topic="${prev.id}">‹ ${escapeHTML(prev.title)}</button>` : "<span></span>"}${next ? `<button type="button" class="primary-button" data-open-topic="${next.id}">Next: ${escapeHTML(next.title)} ›</button>` : ""}`;
}
async function renderVoice() {
  const topicId = currentTopicId;
  $("#rec-button").disabled = !canRecord() && !recording; setVoiceHelp(voiceProblem());
  const clips = (await allClips()).filter(c => c.topicId === topicId).sort((x, y) => y.created.localeCompare(x.created));
  if (topicId !== currentTopicId) return;
  clipUrls.forEach(url => URL.revokeObjectURL(url)); clipUrls = []; clipCache.clear(); hasClips = clips.length > 0; recLabel();
  $("#voice-list").innerHTML = clips.map(c => { clipCache.set(c.id, c); return `<div class="clip" data-seconds="${c.seconds || 0}">
    <div class="clip-main"><button type="button" class="clip-play" data-play aria-label="Play or pause">${ICON.play}</button>
      <div class="clip-info"><strong>${escapeHTML(c.title || "Voice note")}</strong><small>${c.seconds ? `${Math.floor(c.seconds / 60)} min ${c.seconds % 60} sec` : "Audio file"} · ${new Date(c.created).toLocaleDateString([], { day: "numeric", month: "short" })}</small></div>
      <button type="button" class="clip-more" data-more aria-label="More options">⋮</button></div>
    <div class="clip-bar" data-seek><i></i></div>
    <div class="clip-times"><span data-now>0:00</span><span data-total>${c.seconds ? fmt(c.seconds) : "--:--"}</span></div>
    <div class="clip-menu"><button type="button" class="clip-btn" data-rename="${c.id}">Rename</button><button type="button" class="clip-btn" data-download="${c.id}">Download</button><button type="button" class="clip-btn danger" data-delete-clip="${c.id}">Delete</button></div>
    <audio preload="metadata" data-clip-audio="${c.id}"></audio></div>`; }).join("") || `<p class="small-note">No voice notes for this topic yet.</p>`;
  clips.forEach(c => { const url = URL.createObjectURL(c.blob); clipUrls.push(url); $(`[data-clip-audio="${c.id}"]`).src = url; });
}
function recTick() {
  const seconds = Math.floor((Date.now() - recording.started) / 1000);
  $("#rec-timer").textContent = fmt(seconds); recLabel(); $("#rec-button").classList.add("recording");
  if (seconds >= 600) stopRecording();
}
async function stopRecording() {
  const r = recording; if (!r) return; recording = null; clearInterval(recTimer);
  $("#rec-button").classList.remove("recording"); $("#rec-timer").textContent = ""; recLabel();
  const { blob, mime } = await r.stop();
  if (!blob.size) { showToast("Nothing was recorded."); return; }
  await saveClip({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, topicId: r.topicId, subjectId: r.subjectId, created: new Date().toISOString(), seconds: Math.max(1, Math.round((Date.now() - r.started) / 1000)), mime, blob, title: "Voice note" });
  navigator.storage?.persist?.();
  showToast("Voice note saved on this phone.");
  if (notesTopic === r.topicId) renderVoice();
}
async function addFile(input) {
  const file = input.files[0]; input.value = ""; if (!file) return;
  if (file.size > 30e6) { showToast("That file is over 30 MB. Choose a shorter recording."); return; }
  const seconds = await new Promise(resolve => {
    const audio = new Audio(), url = URL.createObjectURL(file); audio.preload = "metadata";
    audio.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(isFinite(audio.duration) ? Math.round(audio.duration) : 0); };
    audio.onerror = () => { URL.revokeObjectURL(url); resolve(0); }; audio.src = url;
  });
  await saveClip({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, topicId: currentTopicId, subjectId: currentSubjectId, created: new Date().toISOString(), seconds, mime: file.type || "audio/mp4", blob: file, title: file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Voice note" });
  navigator.storage?.persist?.(); showToast("Audio saved on this phone."); renderVoice();
}
async function renderNotes() {
  const query = $("#notes-search").value.trim().toLowerCase(), byTopic = {};
  for (const c of await allClips()) (byTopic[c.topicId] = byTopic[c.topicId] || []).push(c);
  const cards = [];
  for (const id of SUBJECT_IDS) for (const topic of subjects[id]?.topics || []) {
    const note = (getTopicProgress(progress, topic.id).notes || "").trim(), clips = byTopic[topic.id] || [];
    if ((!note && !clips.length) || (query && !`${note} ${topic.title}`.toLowerCase().includes(query))) continue;
    const total = clips.reduce((n, c) => n + (c.seconds || 0), 0);
    cards.push(`<button type="button" class="note-card" data-continue="${id}:${topic.id}"><span class="note-meta">${escapeHTML(subjects[id].name)} · ${escapeHTML(topic.title)}</span>${note ? `<span class="note-text">${escapeHTML(note)}</span>` : ""}${clips.length ? `<span class="note-voice">Voice notes: ${clips.length}${total ? ` (${fmt(total)})` : ""}</span>` : ""}</button>`);
  }
  $("#notes-list").innerHTML = cards.join("") || `<p class="small-note">${query ? "Nothing matches your search." : "No notes yet. Open any topic, write the key points or record a voice note, and it will appear here."}</p>`;
}
const audioOf = el => $("[data-clip-audio]", el.closest(".clip"));
document.addEventListener("click", async event => {
  if (event.target.closest('[data-nav="notes"]')) { await renderNotes(); showView("notes"); return; }
  if (event.target.closest("#rec-button")) {
    if (recording) { stopRecording(); return; }
    const problem = voiceProblem();
    if (!canRecord()) { setVoiceHelp(problem); showToast("Recording is blocked here. See the note under Voice notes."); return; }
    try { recording = { ...(await startRecording()), topicId: currentTopicId, subjectId: currentSubjectId, started: Date.now() }; }
    catch (error) {
      const name = error?.name || "";
      const message = /NotAllowed|Security|PermissionDenied/.test(name) ? "Microphone permission was denied. Tap the icon next to the address bar, allow Microphone, then try again. If you are in an editor's built-in preview, open this same address in Chrome."
        : /NotFound/.test(name) ? "No microphone was found on this device."
        : /NotReadable|Abort/.test(name) ? "The microphone is busy. Close other apps that use it and try again."
        : `Could not start recording (${name || "unknown error"}). Use the two buttons below instead.`;
      setVoiceHelp(message); showToast(`${message.split(". ")[0]}.`); return;
    }
    recTick(); recTimer = setInterval(recTick, 500); return;
  }
  const play = event.target.closest("[data-play]");
  if (play) {
    const audio = audioOf(play);
    if (audio.paused) { $$("#voice-list audio").forEach(other => other !== audio && other.pause()); audio.play().catch(() => showToast("This recording can't be played on this phone.")); } else audio.pause();
    return;
  }
  const seek = event.target.closest("[data-seek]");
  if (seek) {
    const audio = audioOf(seek), total = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(seek.closest(".clip").dataset.seconds), box = seek.getBoundingClientRect();
    if (total) audio.currentTime = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * total;
    return;
  }
  const more = event.target.closest("[data-more]");
  if (more) { more.closest(".clip").querySelector(".clip-menu").classList.toggle("open"); return; }
  const rename = event.target.closest("[data-rename]");
  if (rename) {
    const clip = clipCache.get(rename.dataset.rename), name = prompt("Name this voice note", clip.title || "Voice note");
    if (name && name.trim()) { clip.title = name.trim().slice(0, 60); await saveClip(clip); renderVoice(); }
    return;
  }
  const download = event.target.closest("[data-download]"), remove = event.target.closest("[data-delete-clip]");
  if (download) {
    const clip = clipCache.get(download.dataset.download), url = URL.createObjectURL(clip.blob), anchor = document.createElement("a");
    anchor.href = url; anchor.download = `${(clip.title || "voice-note").replace(/[^\w -]+/g, "").trim() || "voice-note"}-${clip.created.slice(0, 10)}.${/mp4|m4a|aac/.test(clip.mime) ? "m4a" : /mpeg|mp3/.test(clip.mime) ? "mp3" : /wav/.test(clip.mime) ? "wav" : "webm"}`;
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  if (remove && confirm("Delete this voice note? This cannot be undone.")) { await deleteClip(remove.dataset.deleteClip); renderVoice(); }
});
document.addEventListener("input", event => { if (event.target.id === "notes-search") renderNotes(); });
document.addEventListener("change", event => { if (event.target.id === "clip-capture" || event.target.id === "clip-file") addFile(event.target); });
// Player display: progress bar, times, play/pause icon. MediaRecorder files report no length at first, so fix that too.
const voiceList = $("#voice-list"), cardOf = el => el.closest(".clip");
voiceList.addEventListener("play", e => { $("[data-play]", cardOf(e.target)).innerHTML = ICON.pause; }, true);
["pause", "ended"].forEach(name => voiceList.addEventListener(name, e => { $("[data-play]", cardOf(e.target)).innerHTML = ICON.play; }, true));
voiceList.addEventListener("timeupdate", e => {
  const audio = e.target, card = cardOf(audio), total = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(card.dataset.seconds);
  $(".clip-bar i", card).style.width = total ? `${Math.min(100, audio.currentTime / total * 100)}%` : "0"; $("[data-now]", card).textContent = fmt(audio.currentTime);
}, true);
voiceList.addEventListener("loadedmetadata", e => {
  const audio = e.target, card = cardOf(audio);
  if (audio.duration === Infinity) { audio.currentTime = 1e7; audio.addEventListener("timeupdate", () => { audio.currentTime = 0; }, { once: true }); }
  else if (isFinite(audio.duration) && !Number(card.dataset.seconds)) $("[data-total]", card).textContent = fmt(Math.round(audio.duration));
}, true);

// ---- Install as an app, offline status
let installPrompt = null;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
async function renderInstall() {
  const lines = [];
  $("#install-button").style.display = installPrompt && !standalone() ? "" : "none";
  lines.push(standalone() ? "You are using the installed app." : installPrompt ? "Tap Install app to add it to your home screen." : "To install: open Chrome's ⋮ menu and tap Install app (or Add to Home screen).");
  if (!window.isSecureContext || !("serviceWorker" in navigator)) lines.push("Offline use needs this page to be opened from https, so it is not available here.");
  else {
    const ready = "caches" in window && Boolean(await caches.match("./index.html")) && Boolean(await caches.match("./data/physics.json"));
    lines.push(ready ? "Offline copy ready: the app works without internet." : "Preparing the offline copy. Keep this page open for a few seconds while online.");
  }
  $("#install-status").textContent = lines.join(" ");
}
window.addEventListener("beforeinstallprompt", event => { event.preventDefault(); installPrompt = event; renderInstall(); });
window.addEventListener("appinstalled", () => { installPrompt = null; renderInstall(); showToast("Installed. Open UTME Mastery from your home screen."); });
document.addEventListener("click", async event => {
  if (!event.target.closest("#install-button") || !installPrompt) return;
  installPrompt.prompt(); await Promise.resolve(installPrompt.userChoice).catch(() => {}); installPrompt = null; renderInstall();
});
if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
  navigator.serviceWorker.ready.then(() => setTimeout(renderInstall, 700));
}
navigator.storage?.persist?.();

function backupAge() { const last = progress.settings?.lastBackup; return last ? (Date.now() - Date.parse(last)) / 864e5 : Infinity; }
function renderBackupStatus() {
  const last = progress.settings?.lastBackup;
  $("#backup-status").textContent = last ? `Last backup: ${new Date(last).toLocaleDateString()}${backupAge() > 7 ? " (over a week ago, please back up again)" : ""}` : "Last backup: never. Tap “Back up progress” now.";
}
const EXAM = new Date(2027, 2, 15), FIRST_PASS = new Date(2027, 1, 15), MIN_PER_OBJECTIVE = 18;
const WEIGHTS = { physics: 0.3, chemistry: 0.25, mathematics: 0.25, english: 0.2 };
function renderPlan() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.ceil((EXAM - today) / 864e5), runway = Math.max(1, Math.ceil((FIRST_PASS - today) / 864e5));
  const hours = progress.settings?.hours || 4;
  let left = 0, total = 0, due = 0;
  for (const id of SUBJECT_IDS) for (const topic of subjects[id]?.topics || []) {
    const state = getTopicProgress(progress, topic.id), m = mastery(topic, state);
    total += topic.objectives.length; left += topic.objectives.filter((_, i) => !state.objectives?.[i]).length;
    if (m.passes === 2 && !m.revision && m.due <= new Date()) due++;
  }
  const need = Math.ceil(left * MIN_PER_OBJECTIVE / runway / 60 / 0.8 * 2) / 2;
  $("#plan-days").textContent = days > 0 ? `${days} days to the UTME · 15 Mar 2027` : "UTME window is here";
  $("#plan-hours").textContent = `${hours} h`;
  $("#plan-rows").innerHTML = ["physics", "chemistry", "mathematics", "english"].filter(id => subjects[id]).map(id => {
    const subject = subjects[id];
    const next = subject.topics.find(t => !mastery(t, getTopicProgress(progress, t.id)).objectives) || subject.topics.find(t => getStatus(t, getTopicProgress(progress, t.id)) !== "mastered");
    return `<div class="plan-row"><b>${escapeHTML(subject.name)}</b><span>${Math.round(hours * 60 * WEIGHTS[id] / 5) * 5} min</span><p>${next ? `Next: ${escapeHTML(next.title)}` : "All topics mastered"}</p>${next ? `<button type="button" class="secondary-button" data-continue="${id}:${next.id}">Continue ›</button>` : ""}</div>`;
  }).join("");
  $("#plan-pace").innerHTML = `${left} of ${total} objectives left. To finish them by 15 Feb, leaving 4 weeks for revision and past questions, you need about <strong>${Math.ceil(left / runway)} a day</strong> and roughly <strong>${need} h/day</strong> (my estimate: ${MIN_PER_OBJECTIVE} min per objective including practice, 80% of your time on new objectives).${hours < need ? " <strong>You are below this. Raise your daily time.</strong>" : ""}${due ? ` Revision tests due: ${due}.` : ""}${backupAge() > 7 ? " <strong>Backup due: tap “Back up progress” at the bottom of this page.</strong>" : ""}`;
}
document.addEventListener("click", event => {
  const go = event.target.closest("[data-continue]");
  if (go) { const [subjectId, topicId] = go.dataset.continue.split(":"); openSubject(subjectId); openTopic(topicId); return; }
  const step = event.target.closest("[data-hours]");
  if (step) {
    const hours = Math.min(8, Math.max(1, (progress.settings?.hours || 4) + Number(step.dataset.hours)));
    progress.settings = { ...progress.settings, hours }; saveProgress(progress); renderPlan();
  }
});

function syncDots() {
  const slides = $("#slides"), step = slides.children[1]?.offsetLeft || 0, page = step ? Math.round(slides.scrollLeft / step) : 0;
  $$("#dots button").forEach((dot, index) => dot.classList.toggle("on", index === page));
}
$("#slides").addEventListener("scroll", syncDots, { passive: true });
document.addEventListener("click", event => {
  const button = event.target.closest("[data-slide]");
  if (button) $("#slides").scrollTo({ left: $("#slides").children[Number(button.dataset.slide)].offsetLeft, behavior: "smooth" });
});

function renderDashboard() {
  const list = SUBJECT_IDS.map(id => subjects[id]).filter(Boolean);
  const overall = getOverallStats(list, progress);
  $("#overall-percent").textContent = `${overall.percent}%`;
  $("#overall-count").textContent = `${overall.mastered} of ${overall.total} topics mastered`;
  $("#overall-coverage").textContent = `Objectives ticked: ${overall.coverage}%. Each subject counts 25% of both figures.`;
  $("#overall-bar").style.width = `${overall.percent}%`;
  $("#topic-total-label").textContent = `${overall.total} syllabus topics`;
  $("#learning-count").textContent = overall.active;
  $("#mastered-count").textContent = overall.mastered;
  $("#attempt-count").textContent = overall.tests;
  $("#tiles").innerHTML = list.map(subject => {
    const stats = getSubjectStats(subject, progress), bank = questionBank.filter(q => q.subjectId === subject.id).length;
    return `<button class="tile" data-open-subject="${subject.id}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[subject.id] || ""}</svg><strong>${escapeHTML(subject.name)}</strong><span class="q">${EXAM_QUESTIONS[subject.id]} questions</span><small>${bank} practice Qs</small><small>${stats.percent}% mastered</small></button>`;
  }).join("");
  syncDots(); renderPlan(); renderBackupStatus(); renderInstall();
  $("#topic-count-tag").textContent = `${overall.total} syllabus topics`;
  $("#subject-grid").innerHTML = list.map(subject => {
    const stats = getSubjectStats(subject, progress);
    return `<button class="subject-card" data-open-subject="${subject.id}" style="--card-color:${SUBJECT_COLORS[subject.id]}">
      <div class="subject-top"><span class="subject-code">${subject.code}</span><span class="subject-percent">${stats.coverage}% ticked · ${stats.percent}% mastered</span></div>
      <h3>${escapeHTML(subject.name)}</h3><p>${escapeHTML(subject.description)}</p>
      <div class="progress-track"><div class="progress-fill" style="width:${stats.percent}%"></div></div>
      <div class="card-foot"><span>${stats.mastered}/${stats.total} mastered</span><span>${stats.started} started →</span></div>
    </button>`;
  }).join("");
}

function openSubject(subjectId) {
  const subject = getSubject(subjectId); if (!subject) return;
  currentSubjectId = subjectId;
  renderSubject(); showView("subject");
}
function renderSubject() {
  const subject = getSubject(currentSubjectId); if (!subject) return;
  const stats = getSubjectStats(subject, progress);
  $("#subject-header").innerHTML = `<p class="eyebrow">${subject.code} · ${subject.topics.length} OFFICIAL TOPIC HEADINGS</p><h1>${escapeHTML(subject.name)}</h1><p>${escapeHTML(subject.description)}</p>
    <div class="subject-progress"><div class="progress-track"><div class="progress-fill" style="width:${stats.percent}%"></div></div><strong>${stats.percent}% mastered</strong></div>
    <p class="small-note">${stats.mastered} mastered · ${stats.learning} learning · ${stats.practising} practising · ${stats.total-stats.started} not started</p>`;
  renderTopicList();
}
function renderTopicList() {
  const subject = getSubject(currentSubjectId); if (!subject) return;
  const query = $("#topic-search").value.trim().toLowerCase();
  const filter = $("#topic-filter").value;
  const filtered = subject.topics.filter(topic => {
    const state = getTopicProgress(progress, topic.id);
    return (filter === "all" || getStatus(topic, state) === filter) && (!query || topicSearchText(topic).includes(query));
  });
  let lastSection = "";
  const cards = [];
  filtered.forEach(topic => {
    if (topic.section !== lastSection) {
      lastSection = topic.section;
      cards.push(`<div class="section-title topic-section-title"><div><p class="eyebrow">SUBJECT AREA</p><h2>${escapeHTML(lastSection)}</h2></div></div>`);
    }
    const state = getTopicProgress(progress, topic.id);
    const objectiveCount = (state.objectives || []).filter(Boolean).length;
    const tests = (state.attempts || []).length;
    cards.push(`<article class="topic-row" role="button" tabindex="0" data-open-topic="${topic.id}">
      <span class="topic-number">${String(subject.topics.indexOf(topic)+1).padStart(2,"0")}</span>
      <div class="topic-main"><h3>${escapeHTML(topic.title)}</h3><p>${objectiveCount}/${topic.objectives.length} objectives checked · ${tests} tests recorded</p></div>
      <div class="topic-side"><span class="status-pill ${getStatus(topic, state)}">${statusLabel(getStatus(topic, state))}</span><span class="topic-arrow">›</span></div>
    </article>`);
  });
  $("#topic-list").innerHTML = cards.length ? cards.join("") : `<div class="empty-state">No topics match this filter.</div>`;
}

function renderTopic() {
  const subject = getSubject(currentSubjectId), topic = getTopic(currentSubjectId, currentTopicId);
  if (!subject || !topic) return;
  const state = getTopicProgress(progress, topic.id);
  const checked = state.objectives || [];
  const attempts = state.attempts || [];
  const localQuestions = questionBank.filter(question => question.topicId === topic.id && question.subjectId === subject.id);
  const objectivesDone = checked.filter(Boolean).length;
  const status = getStatus(topic, state), m = mastery(topic, state), tick = ok => ok ? "✅" : "⬜";
  const at = subject.topics.indexOf(topic), prev = subject.topics[at - 1], next = subject.topics[at + 1];
  $("#topic-detail").innerHTML = `
    <div class="detail-hero"><p class="eyebrow">${escapeHTML(subject.name)} · TOPIC ${subject.topics.indexOf(topic)+1} OF ${subject.topics.length}</p><h1>${escapeHTML(topic.title)}</h1><p>${escapeHTML(topic.section)} · ${objectivesDone}/${topic.objectives.length} objectives checked</p>
      <div class="detail-meta"><span class="status-pill ${status}">${statusLabel(status)}</span><span class="muted">${attempts.length} test attempts</span><span class="muted">${localQuestions.length} built-in questions</span></div>
    </div>
    <div class="detail-panel"><h2>Subtopics</h2><p class="small-note" style="margin-top:-6px;margin-bottom:12px">Official JAMB syllabus wording. Study every point from your textbooks, then tick the objectives below.</p><ul class="subtopics">${topic.contents.map(item => { const m = /^(\([a-zA-Z]+\))\s*([\s\S]*)$/.exec(item); return m ? `<li><b>${escapeHTML(m[1])}</b>${escapeHTML(m[2])}</li>` : `<li>${escapeHTML(item)}</li>`; }).join("")}</ul></div>
    <div class="detail-panel"><h2>Learning objectives</h2><div class="check-list">${(topic.objectiveGroups || [{ intro: "Candidates should be able to:", from: 0, to: topic.objectives.length }]).map(group => `<p class="small-note group-intro">${escapeHTML(group.intro)}</p>` + topic.objectives.slice(group.from, group.to).map((item, i) => `<label class="check-item"><input type="checkbox" data-objective="${group.from + i}" ${checked[group.from + i] ? "checked" : ""}><span>${escapeHTML(item)}</span></label>`).join("")).join("")}</div>
      <div class="detail-actions"><button class="secondary-button" data-set-status="learning">Mark learning</button><button class="secondary-button" data-set-status="practising">Mark practising</button></div>
      <p class="small-note"><strong>Mastery is automatic</strong> (tests need ${MIN_QUESTIONS}+ questions and 90%+; a later miss resets the count)<br>${tick(m.objectives)} All objectives ticked<br>${tick(m.passes === 2)} Passing assessments: ${m.passes} of 2<br>${tick(m.revision)} Revision test ${m.due && !m.revision ? `on or after ${m.due.toLocaleDateString()}` : `${REVISION_DAYS}+ days after the second pass`}</p>
    </div>
    <div class="detail-panel"><h2>Test evidence</h2><p class="small-note" style="margin-top:-7px;margin-bottom:14px">Record results from a timed test. You can use the built-in sample quiz or questions from a verified JAMB practice source.</p>
      <form id="score-form" class="score-form"><input type="number" name="score" min="0" step="1" placeholder="Score" required><span>out of</span><input type="number" name="total" min="1" step="1" placeholder="Total" required><button class="primary-button" type="submit">Record result</button></form>
      <div class="attempt-list">${attempts.length ? attempts.slice().reverse().map(attempt=>`<div class="attempt-item"><span>${new Date(attempt.date).toLocaleDateString()} · ${escapeHTML(attempt.source || "Test")}</span><strong>${attempt.score}/${attempt.total} (${attempt.percent}%)${attempt.total < MIN_QUESTIONS ? " · too short for mastery" : ""}</strong></div>`).join("") : `<p class="small-note">No test results recorded yet.</p>`}</div>
    </div>
    <div class="detail-panel"><h2>Practice questions</h2><div class="detail-actions">${localQuestions.length ? `<button class="primary-button" id="start-topic-quiz">Practise ${localQuestions.length} built-in question${localQuestions.length===1?"":"s"}</button>` : ``}</div>
      ${!localQuestions.length ? `<p class="small-note">No built-in sample questions are attached to this topic yet. You can still practise from your past-question materials and record the score above.</p>` : `<p class="small-note">Original sample questions, not JAMB past questions.${localQuestions.length < MIN_QUESTIONS ? ` Too few to count toward mastery: record ${MIN_QUESTIONS}+ question tests from other materials above.` : ""}</p>`}
    </div>`;
  renderNotesPanel();
}

function openTopic(topicId) {
  const topic = getTopic(currentSubjectId, topicId); if (!topic) return;
  currentTopicId = topicId; notesTopic = null; renderTopic(); showView("topic");
}
function startQuiz(topicId = null, subjectId = null, only = null) {
  activeQuizTopicId = topicId;
  currentQuizQuestions = questionBank.filter(q => (!topicId || q.topicId === topicId) && (!subjectId || q.subjectId === subjectId) && (!only || only.includes(q.id)));
  quizId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; quizSubject = subjectId; quizRetry = Boolean(only);
  if (!currentQuizQuestions.length) { showToast("No sample questions are available for that selection yet."); return; }
  quizAnswers = {}; quizSubmitted = false;
  renderQuiz(); showView("quiz");
}
function renderQuiz() {
  const topic = activeQuizTopicId ? getTopic(currentSubjectId, activeQuizTopicId) : null;
  $("#quiz-back").textContent = topic ? "← Back to topic" : "← Practice";
  $("#quiz-content").innerHTML = `<div class="page-heading"><p class="eyebrow">ORIGINAL PRACTICE SET</p><h1>${topic ? escapeHTML(topic.title) : "Practice session"}</h1><p>${currentQuizQuestions.length} questions · Select one answer for each question, then submit.</p></div>
    ${currentQuizQuestions.map((item,index)=>`<article class="quiz-card"><p class="eyebrow">QUESTION ${index+1} · ${escapeHTML(getSubject(item.subjectId).name)}</p><h2 class="quiz-q">${escapeHTML(item.question)}</h2>${item.options.map((option,optIndex)=>`<label class="quiz-option"><input type="radio" name="q-${item.id}" value="${optIndex}" ${quizAnswers[item.id]===optIndex?"checked":""} ${quizSubmitted?"disabled":""}><span><strong>${String.fromCharCode(65+optIndex)}.</strong> ${escapeHTML(option)}</span></label>`).join("")}${quizSubmitted ? `<div class="quiz-feedback"><strong>${quizAnswers[item.id]===item.answerIndex?"Correct":"Not quite"}.</strong> ${escapeHTML(item.explanation)}</div>` : ``}</article>`).join("")}
    <button class="primary-button" id="submit-quiz" ${quizSubmitted?"disabled":""}>Submit answers</button>
    ${quizSubmitted ? `<div class="quiz-result"><p class="eyebrow">YOUR RESULT</p><strong id="quiz-score">${currentQuizQuestions.filter(item=>quizAnswers[item.id]===item.answerIndex).length}/${currentQuizQuestions.length}</strong><p class="small-note">${Math.round(currentQuizQuestions.filter(item=>quizAnswers[item.id]===item.answerIndex).length/currentQuizQuestions.length*100)}% correct. Review every explanation, then practise again later.</p>${activeQuizTopicId && !quizRetry ? (getTopicProgress(progress, activeQuizTopicId).attempts.some(a => a.quizId === quizId) ? `<button class="secondary-button" disabled>Result recorded ✓</button>` : `<button class="secondary-button" id="record-quiz-score">Record this result against topic</button>`) : ``}${missed().length ? `<button class="secondary-button" id="retry-quiz">Retry ${missed().length} missed</button>` : ``}<p class="small-note">${activeQuizTopicId ? (quizRetry ? "Retries of missed questions are practice only." : "") : "Score saved to your practice history."}</p></div>` : ``}`;
}
function missed() { return currentQuizQuestions.filter(q => quizAnswers[q.id] !== q.answerIndex).map(q => q.id); }
function submitQuiz() {
  quizSubmitted = true;
  if (!activeQuizTopicId) {
    const total = currentQuizQuestions.length;
    recordSession(progress, { id: quizId, subject: quizSubject || "all", score: total - missed().length, total, missed: missed(), retry: quizRetry });
  }
  renderQuiz();
}
function recordQuizScore() {
  if (!activeQuizTopicId) { showToast("Open a topic first to record a topic-specific result."); return; }
  const score = currentQuizQuestions.filter(item=>quizAnswers[item.id]===item.answerIndex).length;
  recordAttempt(progress, activeQuizTopicId, score, currentQuizQuestions.length, "Built-in original quiz", quizId);
  renderDashboard(); renderTopic(); renderQuiz(); showToast("Quiz result saved to this topic.");
}
function renderPractice() {
  const coverage = SUBJECT_IDS.filter(id => subjects[id]).map(id => {
    const list = questionBank.filter(q => q.subjectId === id);
    return `${escapeHTML(subjects[id].name)}: ${list.length} questions, covering ${new Set(list.map(q => q.topicId)).size} of ${subjects[id].topics.length} topics`;
  }).join("<br>");
  const history = progress.sessions.slice(-10).reverse().map(item => `<div class="attempt-item"><span>${new Date(item.date).toLocaleDateString()} · ${escapeHTML(subjects[item.subject]?.name || "All subjects")}${item.retry ? " (retry)" : ""}</span><strong>${item.score}/${item.total} (${item.percent}%)</strong></div>`).join("");
  $("#practice-info").innerHTML = `<strong>${questionBank.length} original practice questions. Verified past JAMB questions: 0.</strong><br><br>${coverage}<br><br>This is not full syllabus or past-question coverage.<br><br><strong>Recent practice scores</strong>${history || "<br>None saved yet."}`;
}

// Click delegation keeps the interface lightweight and avoids inline event handlers.
document.addEventListener("click", event => {
  const subjectButton = event.target.closest("[data-open-subject]");
  if (subjectButton) { openSubject(subjectButton.dataset.openSubject); return; }
  const topicRow = event.target.closest("[data-open-topic]");
  if (topicRow) { openTopic(topicRow.dataset.openTopic); return; }
  const statusButton = event.target.closest("[data-set-status]");
  if (statusButton) {
    const next = statusButton.dataset.setStatus;
    const topic = getTopic(currentSubjectId,currentTopicId);
    const state = getTopicProgress(progress,currentTopicId);
    updateTopicProgress(progress,currentTopicId,{status:next}); renderDashboard(); renderSubject(); renderTopic(); showToast(`Topic status: ${statusLabel(getStatus(topic, getTopicProgress(progress,currentTopicId)))}.`); return;
  }
  if (event.target.closest("#save-notes")) {
    const state=getTopicProgress(progress,currentTopicId); updateTopicProgress(progress,currentTopicId,{notes:$("#topic-notes").value}); showToast("Notes saved on this device."); return;
  }
  if (event.target.closest("#start-topic-quiz")) { startQuiz(currentTopicId,currentSubjectId); return; }
  if (event.target.closest("#submit-quiz")) {
    if (Object.keys(quizAnswers).length < currentQuizQuestions.length) { showToast("Answer every question before submitting."); return; }
    submitQuiz(); return;
  }
  if (event.target.closest("#record-quiz-score")) { recordQuizScore(); return; }
  if (event.target.closest("#retry-quiz")) { startQuiz(activeQuizTopicId,quizSubject,missed()); return; }
  if (event.target.closest("#subject-back")) { renderDashboard(); showView("dashboard"); return; }
  if (event.target.closest("#topic-back")) { renderSubject(); showView("subject"); return; }
  if (event.target.closest("#quiz-back")) { if(activeQuizTopicId){renderTopic();showView("topic");}else{renderPractice();showView("practice");} return; }
  if (event.target.closest("#practice-back")) { renderDashboard(); showView("dashboard"); return; }
  if (event.target.closest("#home-button") || event.target.closest('[data-nav="dashboard"]')) { renderDashboard(); showView("dashboard"); return; }
  if (event.target.closest('[data-nav="practice"]')) { renderPractice(); showView("practice"); return; }
  if (event.target.closest("#start-practice")) {
    const chosen = $("#practice-subject").value;
    startQuiz(null,chosen === "all" ? null : chosen); return;
  }
  if (event.target.closest("#export-button")) {
    progress.settings = { ...progress.settings, lastBackup: new Date().toISOString() }; saveProgress(progress); renderBackupStatus(); renderPlan();
    const blob=new Blob([exportProgress(progress)],{type:"application/json"}); const url=URL.createObjectURL(blob); const anchor=document.createElement("a"); anchor.href=url; anchor.download=`utme-mastery-backup-${new Date().toISOString().slice(0,10)}.json`; anchor.click(); URL.revokeObjectURL(url); showToast("Progress backup exported."); return;
  }
});

document.addEventListener("input", event => {
  if (event.target.id === "topic-notes") updateTopicProgress(progress, currentTopicId, { notes: event.target.value });
});

const summary = p => `${Object.keys(p.topics).length} topics, ${Object.values(p.topics).reduce((n, t) => n + t.attempts.length, p.sessions.length)} scores`;

document.addEventListener("change", event => {
  if (event.target.matches("[data-objective]")) {
    const index=Number(event.target.dataset.objective); const topic=getTopic(currentSubjectId,currentTopicId); const state=getTopicProgress(progress,currentTopicId); const updated=(state.objectives||[]).slice(); updated[index]=event.target.checked; updateTopicProgress(progress,currentTopicId,{objectives:updated}); renderSubject(); renderTopic(); return;
  }
  if (event.target.matches('input[type="radio"][name^="q-"]')) {
    const questionId=event.target.name.slice(2); quizAnswers[questionId]=Number(event.target.value); return;
  }
  if (event.target.matches("#import-file")) {
    const file=event.target.files?.[0]; if(!file)return; const reader=new FileReader(); reader.onload=()=>{try{const data=readBackup(String(reader.result));migrateSyllabus(data);if(!confirm(`Replace current progress (${summary(progress)}) with this backup (${summary(data)})?`))return;progress=importProgress(data,progress);renderDashboard();renderPractice();showView("dashboard");showToast("Progress restored.");}catch(error){showToast(error.message||"Could not restore that backup.");}}; reader.readAsText(file); event.target.value="";
  }
});
$("#topic-search").addEventListener("input",renderTopicList);
$("#topic-filter").addEventListener("change",renderTopicList);
document.addEventListener("submit",event=>{
  if (!event.target.matches("#score-form")) return;
  event.preventDefault(); const form=new FormData(event.target); const score=Number(form.get("score")),total=Number(form.get("total"));
  if(!Number.isInteger(score)||!Number.isInteger(total)||total<1||score<0||score>total){showToast("Enter a valid score and total.");return;}
  recordAttempt(progress,currentTopicId,score,total,"External timed test");renderDashboard();renderSubject();renderTopic();showToast("Test result recorded.");
});

async function initialize() {
  try {
    const loaded=await Promise.all(SUBJECT_IDS.map(async id=>{
      const response=await fetch(`./data/${id}.json`);
      if(!response.ok) throw new Error(`Could not load ${id}.json (${response.status}).`);
      return [id,await response.json()];
    }));
    subjects=Object.fromEntries(loaded);
    const moved=migrateSyllabus(progress); saveProgress(progress);
    if(moved) setTimeout(()=>showToast("Syllabus updated to the official JAMB wording. Old objective ticks were set aside (kept in your backup). Notes and test scores are kept."),700);
    const questionResponse=await fetch("./data/questions.json");
    if(questionResponse.ok){const bank=await questionResponse.json();questionBank=Array.isArray(bank.questions)?bank.questions:[];}
    const expected=Object.values(subjects).reduce((sum,item)=>sum+item.topics.length,0);
    $("#topic-total-label").textContent=`${expected} syllabus topics`;
    renderDashboard(); renderPractice();
  } catch(error) {
    console.error(error);
    $("#dashboard-view").innerHTML=`<div class="empty-state"><h2>Project files could not be loaded</h2><p style="margin-top:9px">Open this project through SPCK’s Preview/local server, not by opening index.html as a standalone file. Keep the <strong>data</strong>, <strong>css</strong> and <strong>js</strong> folders beside index.html. Then refresh the preview.</p><p class="small-note">${escapeHTML(error.message)}</p></div>`;
  }
}
initialize();
