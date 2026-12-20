UTME MASTERY 2027 — COMPLETE PERSONAL STUDY TRACKER

WHAT IS INCLUDED
- index.html: application entry point
- css/style.css: responsive mobile-first interface
- js/app.js: dashboard, navigation, topic views and quizzes
- js/tracker.js: topic and overall progress calculations
- js/storage.js: local progress storage and backup/restore
- data/english.json: Use of English syllabus checklist
- data/mathematics.json: Mathematics syllabus checklist
- data/physics.json: Physics syllabus checklist
- data/chemistry.json: Chemistry syllabus checklist
- data/questions.json: original sample practice questions

HOW TO OPEN IN SPCK EDITOR
1. Extract this ZIP archive.
2. Open the extracted utme-mastery-complete folder as a project in SPCK Editor.
3. Open index.html and launch SPCK Preview / its local preview server.
4. Do not open index.html directly as a file:// page. The app loads its JSON data files using fetch, so it needs the local preview server.
5. Once the dashboard loads, tap a subject and open any syllabus topic.

HOW PROGRESS WORKS
- Check the learning objectives as you master them.
- Set a topic to Learning or Practising.
- Record scores from timed topic tests, including tests completed outside the app.
- Mastery is automatic: all objectives, two tests of 10+ questions at 90%+, then a revision test 7+ days later. A later miss resets the count; scores are kept.
- Notes, objective checks, statuses and test attempts are saved in this browser on this device.
- Use Backup at the top of the app regularly. Restore imports a previously exported JSON backup.

PRACTICE QUESTION NOTE
The bundled questions are ORIGINAL sample questions written for this app. They are NOT official JAMB past questions and are not a complete past-question bank. Use a trusted past-question source alongside the syllabus and record your scores in each topic.

SYLLABUS NOTE
The subject files provide structured study checklists based on JAMB's published 2027 UTME syllabus material available through IBASS as at 16 December 2026. The checklist is not a substitute for the full official syllabus PDF. JAMB/IBASS is the final authority if any correction or update is issued.
Official JAMB: https://www.jamb.gov.ng/
JAMB IBASS: https://ibass.jamb.gov.ng/

PRIVACY / DATA
The app has no account, server, analytics or external API. Study progress is stored locally in the browser's localStorage. Clearing the browser/app data may erase progress, so export backups regularly.

data/official/ holds the verbatim official JAMB syllabus (see EXTRACTION_REPORT.txt). The app does not read it yet.

Syllabus data (data/*.json) now uses the official JAMB wording. Old objective ticks were set aside as legacyObjectives; notes and test scores are kept. The Today plan on the home screen uses the 15 March 2027 exam date.

Notes tab: all text notes and voice notes by topic. Voice notes are stored in this browser (IndexedDB), not in the backup file.

PWA: manifest.webmanifest, sw.js and icons/ make it installable and offline-capable. See HOSTING.txt.
