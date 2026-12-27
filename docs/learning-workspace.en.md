# Study workspace and question notes

[한국어](learning-workspace.md) · English · [README](../README.md) · [Privacy](../PRIVACY.md)

## Availability

This guide covers Mac `v0.1.5-beta.1` and Windows `v0.1.5-windows-beta.1` (app version `0.1.5-beta.1`), dated December 27, 2026. Earlier installers lack some of these features; see the [changelog](../CHANGELOG.en.md) for differences. See each release for download hashes and verification limits. Actual ChatGPT account web search has not been verified for this release.

## PDF figures and folders

When you read a PDF without table and paragraph structure one part at a time, the original page opens first, scrolls to the part to read now and shades it. Select the page to enlarge it. If the position cannot be found, as on scanned pages, the page is shown without shading. Translation and the recall source disclosure also include the page. Moving to another passage returns the preview to its linked page; browsing PDF pages does not move the study position. Existing imported PDFs work when their saved originals remain available. A figure crop is sent to AI only when you ask about that figure. If a page fails to load, check the saved original and retry.

Choose a study folder before importing a PDF or text file. Use **Change folder** beside a document to move it later. **Collapse library** and **Expand library** show the current action. These operations preserve the source, translations, answers and notes.

## Study, translation and panels

Use **Study** for reading, answers, feedback and study notes. **Translate** opens translation languages, draft generation and saved drafts. Switching activities does not send an AI request. Choose the model under **AI connection**, rather than the study model settings in the older public installer.

After answering and receiving feedback when reading one part at a time, **Save note and continue** saves the answer, matching feedback and study note together before moving on. The last passage offers **Save note and finish**. Failed saves do not advance; feedback for an earlier answer is not silently reused after edits. The existing study-note step remains available.

Toggle **Library** and **Side panel** independently. Drag a divider to resize; double-click to restore its default width. Tab to the divider and use Left/Right, Shift for larger steps, or Home/End for minimum/maximum width. Widths and collapsed states are saved in local UI storage. Narrow windows collapse panels to preserve reading space; reopening shows an overlay that can be closed with Escape or its close button. A settings-save warning means the layout may not survive restart.

## Import a shared ChatGPT response

1. Paste a public `/s/t_…` or `/share/…` ChatGPT link into **Link or source text** (**Document link** in 0.1.4 and earlier) and fetch the source.
2. Select one response if the link contains several. Preview the text, tables and diagrams; enlarge complex blocks with the original-view control before saving.
3. Saved text and visual blocks remain readable offline. Importing does not require an AI connection.

**This is not a full-response screenshot.** Swallow stores text and a safe DOM/style representation; only some SVG diagrams are preserved as PNG images. Reading view limits prose width, gives code/tables/diagrams more room and horizontal scrolling, and simplifies imported backgrounds and large gaps. Enlarged views show the saved safe representation, not a running copy of the original website.

The reading styles also apply to existing imports without rewriting source text, passage indices, translations or learning records. They cannot restore an image missing from an earlier import. Search, translation and questions use the saved text; they do not automatically interpret diagrams as vision input.

Deleted or access-restricted links may fail. Check the link and sharing scope or import a PDF. Import supports cancellation and a 60-second limit. Editing the source before saving stores text without the imported visual-block anchors.

## Ask about source text

1. Select text and choose **Ask about selection**, or right-click the selection. Keyboard users can Tab to **Ask about this passage** and press Enter.
2. Review **Source to send** and enter the question. Limits are 6,000 selected characters and 1,500 question characters. Include surrounding words when repeated text cannot be uniquely located.
3. Answers are temporary by default. Select **Keep the answer in question notes**, or use **Save question and answer** after receiving it.
4. Reopen saved answers in **Question notes** and jump to their source position. Notes are separate from the original text and do not overwrite study answers or notes. Up to 200 question notes can be saved per document.

Only the selected text and question go to the selected AI provider. The entire document, title, surrounding text and existing study answers are not attached. Images apply only to PDF figure questions: local Ollama also receives the crop, and ChatGPT receives it only when you approve it for that question. Source-only answers may be unable to answer questions requiring outside facts. A source-comparison request to the same model may follow generation; it does not guarantee accuracy.

Cancellation or failure keeps the selection and question available for retry. Failed answers are not saved. If saving fails, keep the answer open and retry saving. Temporary answers disappear when switching documents or closing the app.

## Questions needing external information

With a ChatGPT model selected, enable **Allow web search · this question only**. It is off by default and resets when editing the question, selecting new text, changing models or finishing a request. The selected source remains the primary reference; ChatGPT is asked to search when outside facts or current information are needed, distinguish source evidence from web evidence and provide clickable citations.

Search terms may include parts of the question and selection. Review the source before sending sensitive content. No separate search API key is required, but existing ChatGPT plan/allowed-credit usage and latency may increase. Search depends on model, account and workspace policies. Ollama remains source-only and never silently switches providers.

The answer shows whether search actually ran. **No search ran** means the answer was not checked through web search. A failed search request, or a searched answer without usable citations, is not finalized or automatically saved. Retry with the preserved input or turn search off. The whole request has a 180-second limit and supports cancellation.

Citation links open in the default browser only when clicked. Saved question notes retain search status, citation titles/URLs and their answer positions; reopening does not search again. External evidence is not certified by the source-only comparison check. Citations do not guarantee factual accuracy or freshness; check important claims at the linked source.

## Privacy and storage

Saved notes contain the selected quote and location, question, answer, model/provider and creation time. They are stored in the local learning database, included in document archives and backups, and are not encrypted by the app. Temporary viewing avoids writing a question note to the app database; it does not change the AI provider's retention policy.

Deleting a question note keeps the original and other study records. Deleting its document also removes attached question notes. Separate backups and provider records are not deleted. Shared-response import uses a temporary unauthenticated browser session; it does not reuse existing browser cookies or Swallow's ChatGPT credentials, and importing itself makes no inference request. Reading saved material does not rerun the remote page. See [Privacy](../PRIVACY.md) for storage, backup and transmission details.
