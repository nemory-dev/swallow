# Privacy and local data

[한국어](PRIVACY.md) · English · [Documentation](docs/en/index.md)

Updated: 2026-12-27. Applies to local data and optional AI connections in the Swallow Mac `0.1.5-beta.1` and Windows `0.1.4-beta.1` betas. The study workspace, shared-response import, question notes and web search have been in public installers since 0.1.3. The review schedules, PDF study copies and storage change in 0.1.5 are described [separately](#review-schedules-and-pdf-study-copies-in-015). Public `0.1.0` builds do not have ChatGPT connection. See the [ChatGPT guide](docs/en/chatgpt-beta.md) and [Windows guide](docs/en/windows-preview.md) for platform verification limits. Store distribution and donation services are outside this notice.

Maintainer: **nemory**. Privacy questions and private security reports: **nemory.dev@gmail.com**. Follow the [security reporting process](SECURITY.en.md) for vulnerabilities.

## Study workspace and question notes (0.1.3 and later)

This section applies to 0.1.3 and later installers and to current source, not to 0.1.2 or earlier. See the [feature guide](docs/learning-workspace.en.md).

- Panel widths and collapsed states are saved in local UI storage. Switching layouts or panels does not send AI requests.
- A passage question sends only the selected text you previewed and your question to the selected AI provider. The whole document, title, surrounding sentences, existing answers and study notes are not attached automatically. Images are sent only for the figure questions described below. A source-comparison request to the same model may follow.
- **Allow web search** is off by default and must be enabled for each question. With ChatGPT, search terms may include parts of your question or selection and may reach external search providers through OpenAI’s processing. Usage and latency may increase. Ollama does not offer search, and there is no automatic switch to a paid search provider.
- Temporary answers are not written to the app database. This does not change AI or search providers’ retention policies. Kept question notes store the quote, location, question, answer, model/provider and creation time, plus search status and citation titles/URLs for searched answers. They are included in archives/backups and are not app-encrypted.
- Reopening a question note does not search again. Citation links open in the default browser only when you select them. Deleting a question note keeps the source and other records; deleting the document removes its question notes but not separate backups or provider records.

## Review schedules and PDF study copies in 0.1.5

This section applies to 0.1.5 and later installers, currently published for Mac only.

- Review times for individual study notes and review questions you edit are stored in the same SQLite database. Original questions and feedback are not overwritten; review questions are included in note search. Editing review questions, scheduling and recalling now do not send AI requests.
- On first launch, before upgrading the store from v3 to v4, the app writes `library.pre-note-reviews-v3.sqlite` in the same folder. This copy holds sources, answers and notes up to that point and is not app-encrypted. Deleting documents does not remove it; manage it yourself after confirming your backups.
- **A v4 store cannot be opened by 0.1.4 or earlier.** Returning to an older app requires a full data-folder backup made before updating, which will not contain later work.
- A PDF study copy analyses the saved PDF’s text and structure on your device and stores the result as a new document. The original document and notes remain unchanged, and this action sends no PDF images or text externally.

## What is stored on your device

Swallow stores source text, titles, learning goals, reading positions, answers, review times, AI explanations/feedback, study notes, terms/citations, folders and language settings. Learning data is in `library.sqlite`; PDF copies are in `pdf/`. In-progress answers and PDF notes may also be stored in the interface’s localStorage.

The usual locations are `~/Library/Application Support/Swallow` on macOS and `%LOCALAPPDATA%\Swallow` on Windows. An absolute `SWALLOW_DATA_DIR` overrides the location. Browser preview uses storage for its own origin, independently of desktop data.

**SQLite, PDFs, drafts and backups are not encrypted by the app.** File permissions and OS disk/account protection are separate from app encryption. Older `library.json` files, compressed backups and pre-migration SQLite copies may remain. Compressed archiving is neither deletion nor encryption.

Requested unreviewed translation drafts are stored as document metadata in the same SQLite database, including source sections, translated text, target language, model/connection identity and creation time. They do not replace the source or existing learning records. They are not app-encrypted and are included when archiving, restoring and backing up documents.

## AI and external communication

Reading, answers and study notes work without AI. Study AI uses a local Ollama text model you prepare or a ChatGPT account you explicitly connect. Swallow does not automatically install/download servers or models.

Explanations, feedback and term explanations send the current source passage, limited preceding context, necessary questions/answers and coaching instructions to the selected provider: the same-device server for Ollama or OpenAI’s `https://api.openai.com/v1/responses` for ChatGPT. Document titles and learning goals are excluded from the coach’s factual assessment input. Explanations and term explanations send the source and generated result to the same selected model for review. For feedback, the model chooses a source quotation to compare with the question/answer; the app checks a fixed instruction and exact source match. It does not send feedback to the same model again to grade correctness. Ollama addresses are limited to `127.0.0.1` or `::1` and a port. Known cloud/remote or unverifiable models are rejected. Failure does not switch automatically to a subscription or paid API.

**Optional translation server (source only).** Connecting sends a model list request without any document text (`GET /v1/models`). If supplied, an API key is sent as a Bearer token on both listing and translation. Use HTTPS (HTTP only on 127.0.0.1 or [::1]). Never put secrets in URLs or model IDs. The app retains the key only in memory under OS protection until disconnect or exit. If protection is unavailable it refuses keyed connections. Translation uses the displayed server (`POST /v1/chat/completions`), without redirects or fallback. The operator controls charges, forwarding and retention. Check these before translating a document. Model IDs and a hash of the server address accompany saved drafts in separate optional document metadata. Older builds cannot display those drafts.

Translation sends source pieces, target language and translation instructions to the selected provider when you request it. Installers 0.1.2 and earlier may block ordinary prose containing numbers before inference. Installers 0.1.3 and later and current source translate it and flag sentences whose numbers need checking, preserving the source and records. Code, URLs, formulas, PDF page labels and line breaks use protected markers in the request and are restored locally. Translations are not sent back to the model for semantic approval; they are saved/displayed as drafts of unverified accuracy.

A failed Korean character check can resend the same source/target language once; rejected output is not included in regeneration input. JSON, length, completion, markers and language-character checks must pass before saving a draft. Missing markers alone do not trigger that language retry. If the input exceeds the context budget, it may be split into smaller pieces once. Regeneration shares the section’s 180-second limit and cancellation signal without resetting the deadline.

Whole-document translation sends all translatable text sections in sequence. For PDFs, it sends extracted/OCR text, not page images. Translation does not include learning answers/notes; cancellation preserves already saved sections. Source/translation text is not written to app diagnostic logs.

Local Ollama depends on a correctly configured server and trustworthy metadata. You manage server/proxy forwarding, logging and retention. Localhost alone does not guarantee offline operation; cloud disabling and real offline checks are separate.

PDF copying, extraction/OCR, page viewing and notes are local. Builds up to 0.1.4 never send PDF images to AI. 0.1.5 and later send **only the crop shown in the preview**, and only when you ask about a figure, table or formula in a PDF.

- **Local Ollama:** included without a separate approval. The request goes to a loopback address on this device; the trust boundary above still applies to what that server does.
- **ChatGPT:** off by default and approved for each question. Approval never carries over to the next question or another model. When approved, the source-comparison request includes the same crop. Questions with web search never include it.
- Saved question notes store the figure's position in the PDF, not an image file.

If you cancel importing a scan longer than 30 pages, text already recognised stays temporarily in the `pdf` folder of your data directory so the import can resume. It is removed when the import finishes. The app does not arbitrarily delete old credential files or AI records, or reuse old credentials for a new connection.

### Additional processing for ChatGPT

After you accept the data, usage and account restriction notice and select **Continue with ChatGPT**, the default browser opens OpenAI authentication. Swallow does not collect passwords or browser cookies. A temporary `127.0.0.1` port receives only the authentication callback and closes after login completion, cancellation or timeout. The app verifies PKCE, state, signed ID tokens and permitted plan usage.

Issued credentials, registration identifiers, account email, plan permissions and expiry times are stored in `subscription-v1/credentials.enc`, encrypted with Electron safeStorage using macOS Keychain or Windows OS protection. Connection stops if OS encryption is unavailable. Login tokens are not sent to the renderer, SQLite or diagnostic logs. The connection screen displays account email and connection identifiers, not tokens. The encrypted file is still sensitive; do not share it. It may not decrypt on another device. Unsigned/ad-hoc Mac betas can prompt for Keychain access again after build replacement. Handle OS approval yourself; denial/timeout stops the credential connection.

Startup does not decrypt credentials, sign in automatically, query models or run inference. The OS key store opens asynchronously only when you request a connection/model refresh, with a 30-second wait limit. **Refresh ChatGPT models** or login initiates model retrieval and necessary token refresh. AI requests require selecting a model and requesting a feature. Requests use `store:false`, but this does not eliminate OpenAI’s safety/legal retention or guarantee zero retention. OpenAI’s [privacy policy](https://openai.com/policies/privacy-policy/) and [connection terms](https://openai.com/policies/sign-in-with-chatgpt-terms/) apply.

Requests can use existing plan limits and credits you allow in ChatGPT settings. Explanation reviews and translation splitting/regeneration can make multiple requests per action. OpenAI determines account/model availability and limits. The app does not bypass errors by rotating accounts or switching to paid APIs, and does not purchase credits.

**Terms violations or misuse can lead to blocked app access or account suspension/termination.** Official connection does not guarantee continued or unlimited access. The app shows this risk before connection. Review permissions/allowances in [usage settings](https://chatgpt.com/settings/usage). Gemini/Claude automatic connections and manual web-app execution features are not provided.

Other user-selected actions may communicate externally:

- **Import a public document URL:** the website and its image hosts receive the requested URLs and ordinary HTTP request/IP information. Imported images and tables are stored with the document on your device. Reopening it uses the saved images. Do not put sensitive data in query parameters.
- **Import a ChatGPT shared response (0.1.3 and later):** a separate temporary browser session reads the public sharing page and permitted OpenAI static resources. It does not reuse existing browser cookies or Swallow's ChatGPT credentials. The selected response's text, validated display structure and embedded images are stored with the document. Temporary session data is cleared afterward. Reopening the document does not execute the remote page, and importing itself does not request AI inference.
- **Open a web search:** the selected term becomes a Google search query in the default browser. The app does not automatically search the full source.
- **Read aloud:** uses macOS local voices or installed Windows System.Speech/SAPI5 voices; browser preview also selects only local voices. There is no microphone recording or cloud speech API.
- **Install dependencies/package:** `npm ci` downloads packages/Electron; Windows packaging downloads original license notices. This build-time preparation is separate from learning requests. Packaged Windows PDF/OCR includes Korean/English data, fonts and workers without runtime downloads or OCR-language caches.

Current source has no operator-owned learning sync server, advertising or analytics upload path. Public betas and default development runs have no automatic update feed. Installers are downloaded manually from GitHub releases. This notice will be updated if update servers, donations or data flows change. Websites, browsers, OSes and local AI servers have their own policies.

## Deletion and disconnection

Deleting a document removes its source/translation and associated guides, answers/history, sessions, notes, folder membership and search index from the database. Answer drafts are also cleaned up, with an error shown if storage fails. **PDF copies, unsaved PDF notes, legacy JSON/backups and the original files you selected may remain.** Provider records and OS backups are not deleted on your behalf.

Deleting a folder removes membership, not its documents. Archiving is reversible compressed storage. Storage cleanup optimizes the database; it is not secure erasure or complete deletion of PDFs/backups.

Disconnecting local AI cancels requests and disables its connection in the app. It does not remove server addresses/configuration, model files or server logs. Uninstalling the app does not guarantee deletion of user data or OS backups.

Disconnecting ChatGPT cancels requests, attempts server revocation of the latest refresh token, then removes local tokens. If revocation cannot be confirmed (for example because of a network error), the app says so; revoke access yourself in ChatGPT settings. Host/client registration and verified account identity/email remain in the encrypted file to support reconnecting the same connection. OpenAI account/history records are not deleted.

For complete removal or backup:

1. Fully quit the app and confirm the actual data directory, including any `SWALLOW_DATA_DIR` override.
2. Copy the database, PDFs and required legacy/backups together to a safe local location. Copying only a live SQLite file can miss WAL contents.
3. Manage the intended data, PDFs, backups and interface/browser site storage separately in Finder, File Explorer or the browser. Check Trash/Recycle Bin and OS backup copies too.
4. Revoke past external-account connections in the provider’s settings where needed. Do not arbitrarily delete credentials/models shared with other apps.

## Contact

Sources, learning databases, PDFs and tokens are not automatically sent to the maintainer. When emailing, provide only the minimum information needed, using synthetic examples and sanitized logs. The maintainer cannot promise remote deletion of your local files or another service’s account records.
