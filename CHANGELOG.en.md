# Changelog

[한국어](CHANGELOG.md) · English · [Documentation](docs/en/index.md)

## Unreleased

### Listening

- **Listen to source** moved from the side panel to the reading position above the text. It stays available when a narrow window closes the panel, and pause, resume and stop appear in the same place. While playing, it remains at the top as you scroll.
- **Listen to explanation** sits next to the AI explanation. Voice and speed stay in the side panel under **Voice and speed settings**.
- When reading a PDF by concept, listening covers the whole concept shown instead of one part of it. Regions of scans shown as original images are skipped.
- Removed the empty Read aloud menu from the answer step.

### Scanned PDFs

- Body text that runs beside a figure is now read as text instead of being hidden in the figure. The figure shows only the side without text. Search, listening and questions include this text.
- A new paragraph on the next page no longer appears before the figure that precedes it.
- This applies to newly imported material. Existing material and records do not change.

## 0.1.5-beta.1 — 2026-12-27

Published first for Mac Apple Silicon; Windows x64 will follow after a check on a real PC. This beta updates reading, review and PDF features. **The learning database format changes**, so quit the old app and back up the entire data folder before updating manually. See each release’s VERIFICATION report for what was tested.

### Reading and review

- New material opens straight to the source. Answers and AI explanations/feedback are optional; reading and saving notes continue without AI.
- The reading modes are now **Read one part at a time** (formerly Guided study) and **Read longer sections** (formerly Free reading), and each keeps its own position.
- When reading one part at a time, **Finish later, read next** lets you keep reading without finishing an answer or study note. Your draft answer, AI explanation, feedback and looked-up terms are kept together, and the **Unfinished passages** list returns you to the step you left. They survive restarts, and moving away or returning sends no AI request.
- Adding material now takes one window. Select **Choose file**, or paste a public link or source text into a single field. The title and learning goal stay folded, and the folder is chosen in the same window.
- **Reading settings** offers 14, 15 or 17 px text. Small windows and keyboard use are improved.
- Each study note can be scheduled for review or unscheduled. **Recall now** reviews immediately without changing the schedule; scheduled reviews can continue in sequence or be deferred with **Review later**.
- You can rewrite a review question in your own words and restore the original. The original question and feedback stay intact, and the first-line hint appears only when expanded. PDF notes show the original page and PDF memo.

### PDF tables and passages

- When you read a PDF without table and paragraph structure one part at a time, the original page **shades the part to read now** and scrolls to it. The page sits in a frame that fits the window, and the previous and next buttons stay pinned below. If the position cannot be found, as on scanned pages, the page is shown without shading.
- PDF passages show the original page first and collapse the extracted text, which expands if the page cannot load. This reduces confusion when table rows and columns are mixed in extracted text.
- **Create a study copy with tables and paragraphs** keeps the existing document and adds a new one. It uses tagged PDF structure to restore table headers, empty cells and rows, splits passages by heading and paragraph, and supports hiding columns, revealing rows and jumping to pages and sections.
- PDFs with unclear structure, scanned images and very long rows use the previous handling. Spaces across Korean line breaks are estimated; compare with the original.

### Scanned books and figure questions

- PDF limits are now 256 MB and 600 pages per file.
- **macOS only:** scans longer than 30 pages show page progress; choose the same file again after a cancellation or interruption to resume from the pages already read.
- These scans are read concept by concept, with figures, tables, formulas and code shown as original crops. Unreadable table cells appear as `?`. Text recognition can be wrong, so compare with the original.
- On Windows, long scans are still processed in one pass and the import fails after 120 seconds. Split the file before importing.
- Asking about a PDF figure also sends that crop to local Ollama. If the model cannot read images, Swallow answers from text only and says so. ChatGPT receives the crop only when you approve it for that question. Image support depends on the selected model.

### Local AI

- Ollama 0.40.7, 0.40.16 and 0.40.26 are supported. Other unverified versions are still blocked.

### Storage change and update caution

- The learning database moves from v3 to v4 to add study-note review schedules. First launch writes a `library.pre-note-reviews-v3.sqlite` backup in the same folder.
- **A v4 database cannot be opened by 0.1.4 or earlier.** Returning to an older app requires a full data-folder backup made before updating, which will not contain later work.
- Existing sources, answers, notes, translations and question notes are preserved. Review scheduling, review-question editing and PDF study copies send no AI requests.

## 0.1.4-beta.1 — 2026-12-02

- PDF study passages show the figures and diagrams from their original page by default, with zoom, translation-view and recall-source support. Moving between passages returns to the linked page.
- Choose a study folder before importing a PDF or text file, and check or change a document’s folder from the library.
- The library toggle shows collapse/expand text and a direction icon.
- Sources, passage IDs, translations, answers, notes, reading positions and folder membership are preserved. PDF images are not sent to AI, and there is no database migration.
- Quit the app and back up the whole data folder before updating manually. See each release’s VERIFICATION report for platform test scope.

## 0.1.3-beta.1 — 2026-11-30

Study workspace, translation, shared-response and question update for the Mac Apple Silicon and Windows x64 betas. Quit the app and back up the whole data folder before updating manually. Automatic updates and formal signing/notarization are not provided.

- Translation now covers source text containing numbers and pairs sentences for numeric comparison. Progress and cancellation are shown, and you can move between passages during whole-document translation. Translations are unreviewed drafts.
- Study and translation activities and model settings are separated. Left and right panels can be collapsed, expanded and resized independently, with saved layout, keyboard control and narrow-window support.
- In guided study, the answer, current feedback and study note are saved together before moving to the next passage. Failed saves and stale feedback for an edited answer are guarded against.
- ChatGPT shared links import a selected response’s text, safe DOM/styles and PNG copies of some SVG diagrams. Reading view tidies width, backgrounds and spacing and offers an enlarged view. This is not a full screenshot or a running copy of the remote page.
- Ask about the current passage by drag, right-click or keyboard, with a preview of the text to send. Questions and answers are temporary by default and can be kept as question notes linked to the source position.
- Passage questions add **Allow web search · this question only**, off by default. ChatGPT web search can supplement the source, with actual search status and clickable citations shown and kept. Unsupported, failed or cancelled searches are reported, and Ollama never switches to a remote AI.
- Existing sources, passage indices, translations, answers, feedback and notes are not regenerated or replaced. Optional search metadata stays compatible with existing question notes, and there is no database migration.

Usage, data transfer and limits: [English](docs/learning-workspace.en.md) · [한국어](docs/learning-workspace.md), [Privacy](PRIVACY.en.md).

## 0.1.2-beta.1 — 2026-11-01

Security patch for the Mac Apple Silicon and Windows x64 betas. The verified installers were published without rebuilding from preparation commit `aa3054d1b7cc2fc2c584f2254a89314dbe0ff458`, which includes security commit `11d18dbb274e683249a396a158c52986cb59ae69`.

### Security

- Updated Electron from `44.7.0` to `44.10.1` in response to Node2Shell. Installers include the updated runtime.
- Pinned development Node.js to `24.22.1` with supported range `>=24.22.1 <25`.
- Pinned Node.js in both Windows build and independent clean-smoke verification to `24.22.1`.

### Installation and compatibility

- Both platforms use app version `0.1.2-beta.1`: a DMG for macOS 15+ Apple Silicon and a ZIP for Windows 11 x64.
- Fully quit the app and back up learning data before manually updating. Automatic updates are unavailable.
- Mac builds have only local ad-hoc integrity signing, without Developer ID signing or Apple notarization. Windows builds are unsigned.
- This release’s verification does not include real user data or real ChatGPT accounts. Each platform release includes its verification scope and installer hashes.
