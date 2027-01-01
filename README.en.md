# Swallow

[한국어](README.md) · English · [Documentation](docs/en/index.md)

**Read for free. Remember in your own words. Connect AI when you choose.**

Swallow is a **free, open-source desktop learning app**. Read a short passage, recall it in your own words, save a study note and return for review. You can start without an account or an AI connection. The app includes **English and Korean interfaces**.

| Download | Supported devices | Installation |
| --- | --- | --- |
| **[Windows beta 0.1.4 ZIP](https://github.com/nemory-dev/swallow/releases/download/v0.1.4-windows-beta.1/Swallow-0.1.4-beta.1-windows-x64-trial-unsigned.zip)** · [Checksum](https://github.com/nemory-dev/swallow/releases/download/v0.1.4-windows-beta.1/SHA256SUMS) | Windows 11 · Intel/AMD x64 | Extract the entire ZIP and run `Swallow.exe` |
| **[Mac beta 0.1.5 DMG](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-beta.1/Swallow-0.1.5-beta.1-macOS-arm64-unsigned.dmg)** · [Checksum](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-beta.1/SHA256SUMS.txt) | macOS 15+ · Apple Silicon (M1 or later) | Open the DMG and copy the app to Applications |

Running a packaged app does not require Node.js, npm or source code. GitHub’s **Code → Download ZIP** and release **Source code** archives are not installers. The [project website](https://nemory-dev.github.io/swallow/) has screenshots and Korean installation instructions; English instructions are below and in the [Windows guide](docs/en/windows-preview.md).

The latest betas are Mac `0.1.5-beta.1` and Windows `0.1.4-beta.1`. Windows 0.1.5 will follow after a check on a real PC. Both have optional [ChatGPT plan connection](docs/en/chatgpt-beta.md). Windows builds are unsigned. Mac builds have no Developer ID signature or Apple notarization. Automatic updates are not available. Windows CI covers synthetic ChatGPT authentication, OS credential protection, storage and PDF tests; **this version’s real Windows PC login/inference and speaker/headphone playback remain unverified**.

## What you can do

- **Use every feature for free.** No Swallow signup, subscription or payment details are required. Independently authored code and documentation are available under the [MIT license](LICENSE); third-party components retain their own terms.
- **Choose optional AI.** Connect a separately installed Ollama text model on your computer, or explicitly connect an eligible ChatGPT account. ChatGPT requests send selected source text, context, questions and answers to OpenAI and may use your plan allowance or permitted credits.
- **Read, recall and review.** Work through short passages, answer in your own words, save study notes and resume your reading and review history.
- **Bring your own material.** Import text, Markdown, public web documents and PDFs. View PDF pages, add notes, extract Korean/English scanned text with local OCR and use local OS voices.
- **Keep records on your device.** Organize sources in folders and search them. Reading, answers, notes and review remain available without AI.

### Start with optional AI

For Ollama, install and start a local text model yourself, open **AI connection**, connect to the server on the same computer and select a model. Swallow does not install servers or download models. See [Local AI](#local-ai) for supported versions and model checks.

For ChatGPT, open **AI connection → ChatGPT plan connection · Beta**, read and accept the data, usage and account restriction notice, then select **Continue with ChatGPT**. Sign in on OpenAI’s page and allow plan usage. Handle OS security prompts yourself. Choose a model marked **· ChatGPT** under **AI connection**. After restarting, use **Refresh ChatGPT models** to unlock the saved connection.

OpenAI determines account eligibility, models and limits. **Misuse or violations of provider terms may result in blocked app access or account suspension/termination.** See the [connection and recovery guide](docs/en/chatgpt-beta.md). Gemini/Claude connections and manual web-app copy-and-run features are not included. AI and OCR output should be compared with the source.

## Future platforms

iOS and Android releases are planned subject to platform development and testing; they are not currently available. Chrome extensions and Claude/ChatGPT plugins are ideas to review against official integration and permission requirements. Their implementation and release dates are not confirmed.

## Install the Mac DMG

Requires **macOS 15.0+ and Apple Silicon**. There is no Intel Mac installer. The configured minimum is macOS 15.0; the tested device runs macOS 15.6.1 on M1 Pro. Other OS/device combinations are not verified. Packaged apps do not require Node, npm, Xcode or a source checkout. Ollama is needed only if you choose local AI.

The 0.1.5 beta includes Electron 44.10.1 and Node.js 24.22.1. Each release’s `BUILD-INFO.json` and `VERIFICATION-macOS-ko.md` (Korean) describe the build and what was tested. Real ChatGPT account login, inference and web search, and Mac Keychain recovery are not verified for this release. See the [changelog](CHANGELOG.en.md) for new features and differences from earlier versions.

1. Download the official [`Swallow-0.1.5-beta.1-macOS-arm64-unsigned.dmg`](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-beta.1/Swallow-0.1.5-beta.1-macOS-arm64-unsigned.dmg).
2. Quit Swallow with `⌘Q`. If you have learning records, press `⌘⇧G` in Finder, go to `~/Library/Application Support/`, and copy the entire **Swallow** folder to a safe local location. If you set `SWALLOW_DATA_DIR`, copy that folder. See [Storage, backup and deletion](#storage-backup-and-deletion) for details. **0.1.5 changes the learning database format; returning to 0.1.4 or earlier requires this copy.**
3. Open the DMG and drag **Swallow.app** into **Applications**. Choose **Replace** if Finder finds an existing copy. Confirm any installation permission yourself.
4. Eject the Swallow disk image in Finder. If you upgraded, select Swallow in **Applications** and press `⌘I` (**Get Info**) to confirm version `0.1.5-beta.1`.
5. Read the security guidance below, then open **Applications → Swallow**. If you upgraded, check that your existing documents and study notes are available. For a fresh installation, follow [Your first study session](#your-first-study-session).

### macOS security warnings

This beta has **no Developer ID signature or Apple notarization**. Apple has not verified this developer’s identity or notarized this distribution. Decide whether you trust its origin before opening it.

For a file from the official repository, if macOS says it cannot verify the developer or check the app for malicious software, dismiss the warning. In **System Settings → Privacy & Security → Security → Open Anyway**, verify that the blocked app is Swallow. You may then confirm **Open Anyway** or **Open** in the next dialog. macOS may require a password or Touch ID; managed devices may prohibit this. See [Apple’s instructions](https://support.apple.com/en-us/102445).

**Stop if macOS reports that the app is damaged, will damage your computer or contains malware.** Download the DMG again using the link above and check its checksum. If the warning persists, report the exact message and OS version through [Issues](https://github.com/nemory-dev/swallow/issues). If Open Anyway is unavailable or does not work, do not force execution. Disabling Gatekeeper, deleting quarantine attributes or re-signing a downloaded app is not part of installation. Local execution without a warning does not prove that downloaded copies will open on other devices.

### Check the downloaded file

To verify the download, save [`SHA256SUMS.txt`](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-beta.1/SHA256SUMS.txt) in the same folder as the DMG. If you used the default Downloads folder, run these commands in Terminal.

```sh
cd ~/Downloads
shasum -a 256 -c SHA256SUMS.txt
```

The DMG entry must report `OK`. Check the filename and download completion if it does not, and do not install a mismatched file. A checksum checks correspondence with the published file; it does not establish notarization or guarantee safety.

## Run from source

These instructions target **macOS development**. See the [Windows developer guide](docs/en/windows-preview.md#developer-packaging-and-verification) for Windows. Use **Node.js 24 LTS, `>=24.22.1 <25`**; `.nvmrc` pins `24.22.1`. Node 22, 25 and 26 are outside the supported range. Dependencies are pinned by `package-lock.json`.

1. Install Node.js 24 LTS for macOS arm64 and npm from the [official download page](https://nodejs.org/en/download). If you already use nvm, run `nvm install` and `nvm use` in the checkout.
2. Install Git and Xcode Command Line Tools for the Swift PDF helper (`xcode-select --install` if missing). The verified machine also has full Xcode installed; a clean machine with only Command Line Tools is not verified.
3. Reopen your terminal and check the tools:

```sh
git --version
node --version          # >=24.22.1 and <25
npm --version
node -p "process.arch"  # arm64
xcode-select -p
xcrun --find swiftc
```

In a new work folder:

```sh
git clone https://github.com/nemory-dev/swallow.git
cd swallow
npm ci
npm start
```

For an existing checkout, start with `npm ci` in its directory. Installation uses the network. Electron 44 may download its binary on first execution; `npx install-electron --no` downloads it in advance after `npm ci`. See [Electron’s installation guide](https://www.electronjs.org/docs/latest/tutorial/installation).

`npm start` builds the PDF helper and app, then opens the desktop app without a development server.

## Your first study session

No login or Ollama installation is needed. If the interface is Korean, choose **언어 설정 → 앱 표시 언어 → 영어** first.

These steps match Mac 0.1.5 and source runs. Windows 0.1.4 uses different labels; see the [Windows guide](docs/en/windows-preview.md#first-checks).

1. Choose **Read a sample**. The source opens right away.
2. Read it and select **Answer in my own words**. You can also keep reading without answering.
3. Write your answer, then select **More → Preview study note → Save study note**.
4. Confirm **You studied one part and saved a note.** and one saved study note.
5. Fully quit and reopen the app. Confirm that the document, answer and note remain. For source runs, reopen with `npm start`.

You can connect optional AI after this first session.

## Development and browser preview

```sh
npm run dev       # Build, then open the desktop app and development server
npm run preview   # Browser preview
```

Both use `127.0.0.1:5173`; do not run them together. Renderer edits reload automatically in `dev`. Restart the app for changes in `electron/`, `src/shared/` or `src/learning/`. Stop the server with `Ctrl+C`.

Browser preview has separate browser storage for reading, answers, notes, public links and local speech. It does not share desktop records or support AI generation/PDF import. `npm run build` creates development output, not an installer.

## Build a local Mac package

On macOS 15+ / Apple Silicon with the supported Node version and dependencies installed:

```sh
npm run package:mac:arm64  # Build Swallow.app
npm run make:mac:arm64     # Build Swallow.app and a DMG
```

Each command creates a new directory under `artifacts/macos/` and prints its path. Both include a build; run only the second if you need a DMG. Initial packaging may download Electron. The app includes Electron and the PDF helper and runs without source code, Node, npm, Xcode or a development server.

Moving the app does not move its learning data. Development and installed apps share the default data folder; do not open both against it. Use an absolute `SWALLOW_DATA_DIR` for isolated tests and read the [Gatekeeper isolation precautions](CONTRIBUTING.en.md#gatekeeper-testing-and-data-isolation).

The output has a certificate-free **ad-hoc integrity signature**, not Developer ID signing or notarization. The filename’s `unsigned` indicates that limitation. Packaging does not upload, publish a release or create an update feed. See [packaging verification](CONTRIBUTING.en.md#macos-packaging-verification) before sharing a candidate.

## Troubleshooting

| Symptom | Check or recovery |
| --- | --- |
| `node`/`npm` missing or unsupported version | Install/select Node `>=24.22.1 <25`, reopen the terminal and check `node --version`; do not ignore an engine warning. |
| `No such built-in module: node:sqlite` | Select the supported Node version and rerun `npm run check`. Node 22 experimental flags are not the supported setup. |
| `xcrun`/PDF helper build failure | Check `xcode-select -p` and `xcrun --find swiftc`, finish tool installation, then rerun `npm run build`. |
| Slow `Downloading Electron binary...` | Check network/GitHub download access. Try `npx install-electron --no` to run the download separately. |
| Development server cannot start | Check for a duplicate `dev`/`preview` process and stop it with `Ctrl+C`. Use `npm start` for a first run. |
| Playwright module missing | Run `npm ci` and follow [UI verification setup](CONTRIBUTING.en.md#ui-verification-setup). It is a test tool, not a runtime requirement. |
| AI connection or updates unavailable | Learning without AI remains available. Prepare local AI separately; no automatic update feed is provided. |

For help, include the app/Node/npm versions, OS/CPU, reproduction steps and sanitized errors. Do not attach your learning database, sources, PDFs, tokens or credential files.

## Learning and translation

Import text, Markdown, a public URL or PDF. A document opens straight to the source at your last position. **Finish later, read next** lets you keep reading without finishing an answer, and **Unfinished passages** brings you back. With AI connected, you can request an explanation, simpler wording or an example. Answer the question in your own words. Returning for another explanation preserves your answer. Saving a study note records the source or explanation, your answer, unresolved questions and citations; the same passage updates its existing note. Continue to another part or finish for now, then resume later.

Feedback provides a source-comparison instruction and an exact quotation chosen by the model and checked against the source. It does not automatically grade understanding or generate praise/correction. Model-based explanation review does not guarantee factual accuracy. Existing notes are not silently rewritten when prompts change. When you ask about a PDF figure, local Ollama also receives that crop; ChatGPT receives it only when you approve it for that question.

### Import a shared ChatGPT response

Since 0.1.3, the desktop app can import a selected response from a ChatGPT shared link (`/s/t_…` or `/share/…`).

1. Create a link to the response in ChatGPT and check the sharing scope in its preview.
2. In the add-material window, paste it into **Link or source text** (**Document link** in 0.1.4 and earlier) and select **Fetch text**. If the page contains multiple responses, select the one to import.
3. Expand the source preview, check its tables and diagrams, then save. Complex blocks have an enlarged view with zoom controls.
4. The saved source, tables and diagrams can be read offline. Search, translation and AI study use the accompanying text; this feature does not give the AI visual understanding of diagrams.

No AI account connection is required for importing. Pages requiring login/access checks and unsupported interactive graphics can be saved as PDFs and imported instead. The importer preserves a read-only view, not ChatGPT's interactive controls. Site changes can break importing. Loading has a 60-second limit and can be cancelled. Editing the source before saving removes its visual block metadata.

### Translation drafts

In either reading mode, use the source translation draft controls to choose Korean or English and translate the current reading section or the whole document. This language is independent of interface and explanation languages. In guided study, the current-section action covers the reading section containing the small study passage. Source text, answers, notes and reading position remain unchanged.

In the current source, open **AI connection → OpenAI-compatible server** to translate with your own vLLM server. Enter the base URL (e.g. `https://llm.example.com/v1`) and, if required, a key without the `Bearer ` prefix. Click **Connect and list models**, select a model supporting JSON Schema and check the address and model above the translation buttons. Disconnect to restore the usual translation settings. This option is not in published installers. See [data handling](PRIVACY.en.md) before connecting.

By default, translation uses the selected Ollama or ChatGPT model in small sequential pieces. Completed sections are saved and can be reused after cancellation/failure if the source, model, target language and instruction version match. Saved drafts are readable without a server connection. Choosing a language alone does not send a request; changing the model regenerates content only on the next explicit request.

**All translations are unreviewed drafts.** No model-based semantic pass/fail approves their accuracy. They may omit content, mistranslate, alter uncertainty or leave text untranslated. Compare them with the source.

Swallow restores protected code, URLs, formulas, PDF page labels and paragraph breaks. Current-passage and whole-document drafts include sentences with numbers. The app pairs the source and draft sentence by sentence and flags differences in numeric values or recognized units. It saves an unreviewed draft after checking the markers, JSON, response length, completion and target-language characters.

A failed Korean character check may trigger one regeneration from the same source. Context limits may trigger one split into smaller pieces. These share the section’s 180-second timeout and cancellation signal. Completed earlier sections survive failure. New instructions do not reuse old-instruction cache entries or silently delete existing drafts. PDFs translate extracted/OCR text, skip empty pages and do not recreate diagram/table/formula layout. New translation generation is unavailable in browser preview.

## Local AI

Use an Ollama text model you have already installed. Enter `127.0.0.1` or `::1` and a port (default `11434`) in the local AI panel, connect and select a model. The address/model selection persists, but restarting does not automatically query the server or run inference.

- Supported Ollama API contracts are **0.12.0 / 0.24.0 / 0.40.4 / 0.40.7 / 0.40.16 / 0.40.26** (0.40.7 and later from 0.1.5). Other versions are blocked pending compatibility verification; downgrading is not recommended.
- The app checks GGUF text-model digest, completion, context and remote metadata before requests. Cloud, remote and unverifiable models and arbitrary server URLs are rejected. Builds up to 0.1.4 also reject image requests; 0.1.5 and later send a crop only for PDF figure questions, and only to a vision-capable model.
- If the default `gemma4:12b` on Apple Silicon is listed as `safetensors` (MLX), Swallow needs a GGUF variant of that tag.
- Requests send source/context/questions/answers to the selected local server. Failures, timeouts, invalid results and cancellation preserve existing records. No fallback to another provider or paid API occurs.
- Localhost and metadata checks do not guarantee offline operation. You manage Ollama’s cloud/proxy settings, logs and model terms. Actual offline behavior, quality, memory use and latency require separate checks.

Reading and notes remain available when the server is off or no model is installed. Previously saved model selections, explanations, answers and notes are not erased; select an available model yourself.

## English and Korean

Both interfaces are included in the same app. Open **Language settings → App language**. From Korean, use **언어 설정 → 앱 표시 언어 → 영어**.

Set **Explanation language for new passages** independently in the same dialog. A current passage retains the language it started with; the new default applies to subsequent passages. Changing the interface language does not trigger AI calls or translate/overwrite source text, questions, answers, notes or review times.

## Storage, backup and deletion

Default data folders are `~/Library/Application Support/Swallow` on macOS and `%LOCALAPPDATA%\Swallow` on Windows. An absolute `SWALLOW_DATA_DIR` overrides them. **SQLite, PDFs, drafts and backups are not encrypted by the app.** ChatGPT credentials use separate OS-protected encrypted storage.

Fully quit the app before copying the whole data folder to a safe local backup. Copying only a live SQLite file can miss WAL contents and leaves out PDFs. Document deletion can leave PDF copies, unsaved PDF notes, legacy files and backups. Archiving compresses data; it is not deletion or encryption. Do not overwrite your database with an empty file or arbitrarily remove credentials/model files. See [Privacy and local data](PRIVACY.en.md) for transfer, deletion and backup details.

## Verification and source export

```sh
npm run check          # Tests + PDF/type/Vite/Electron/preload build
npm run source:check
npm run source:prepare
```

`source:check` inspects an explicit working-tree allowlist for old unreviewed SDK dependencies, forbidden files, symlinks, limited sensitive patterns and unpublished document links. `source:prepare` copies accepted files to a new `artifacts/public-source/` folder with a SHA-256 manifest. It excludes Git history, dependencies, user databases, credentials, internal plans and installers. It does not commit, push or upload. Pattern checks do not prove that every secret is absent; tests/build and final review are separate.

After building, the Playwright development dependency installed by `npm ci` runs synthetic UI regression:

```sh
(for flow in study folders update ollama i18n translation pdf; do
  node "scripts/test-${flow}-ui.mjs" || exit 1
done)
node scripts/test-chatgpt-ui.mjs
```

Only set `SWALLOW_PLAYWRIGHT_MODULE` if using a separate module’s absolute path. Tests use temporary app storage, synthetic AI/update responses and PDF fixtures. They do not require real accounts or download models/install real updates. They need GUI, localhost and PDF/OCR permissions; speech checks depend on available macOS voices. Record failed or unavailable checks rather than omitting them. These results do not establish real-model quality or packaged-app behavior. See [Contributing](CONTRIBUTING.en.md).

## Optional donations

All features remain free regardless of donations. One-time support is being prepared for independent development and maintenance; donations are **not yet open**. It will not provide exclusive features, early releases, priority support, advertisements or name/logo placement, or promise particular features/delivery dates. No payment details are needed to use Swallow.

## Contributing and contact

Maintainer: **nemory** · **nemory.dev@gmail.com**

- [Documentation index](docs/en/index.md) · [Changelog](CHANGELOG.en.md)
- [Contributing](CONTRIBUTING.en.md) · [Code of conduct](CODE_OF_CONDUCT.md#english)
- [Bug reports and feature requests](https://github.com/nemory-dev/swallow/issues/new/choose)
- [Private security reports](SECURITY.en.md) · [Privacy and local data](PRIVACY.en.md)
- [Original third-party notices](THIRD_PARTY_NOTICES.md)

Do not post real learning data, PDFs, tokens or credential files in public issues or pull requests.
