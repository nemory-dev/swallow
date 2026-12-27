# Windows x64 beta guide

[한국어](../windows-preview.md) · English · [Documentation](index.md)

**[Download the Windows beta ZIP](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/Swallow-0.1.5-beta.1-windows-x64-trial-unsigned.zip)** · [Checksum](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/SHA256SUMS) · Windows 11 / Intel or AMD x64 · Free features · No signup required for learning without AI

This guide covers the `0.1.5-beta.1` Windows x64 ZIP beta, including the study workspace, translation, shared-response import, question notes with optional web search, and official ChatGPT plan connection. Filenames retain the packaging label `trial-unsigned`. Read `BUILD-INFO.json` in the release for the exact source commit and `VERIFICATION-Windows-ko.md` (Korean) for CI/synthetic authentication scope. **This version’s real Windows PC, ChatGPT account login and speaker/headphone playback remain unverified.** Earlier 0.1.0 device results do not establish 0.1.5 compatibility. Other hardware, display scales and organizational policies are not guaranteed.

## Prerequisites

- Windows 11 on Intel/AMD x64 and a writable local folder. Windows ARM64/32-bit are outside this test target.
- Space to extract the entire ZIP. Prefer a short local path such as `C:\Users\YourName\Apps\Swallow`.
- No Node.js, npm, source code, Python, Swift or separate OCR tool is needed to run the app. Prepare Ollama separately only for optional local AI.
- Follow organizational execution and data-handling policies. Learning works without AI; connecting ChatGPT sends necessary source text, questions and answers to OpenAI.

## Download, verify and open

1. Download the official [`Swallow-0.1.5-beta.1-windows-x64-trial-unsigned.zip`](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/Swallow-0.1.5-beta.1-windows-x64-trial-unsigned.zip), [`SHA256SUMS`](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/SHA256SUMS) and [`BUILD-INFO.json`](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/BUILD-INFO.json) into the same folder. `Source code (zip)` is not the app. Developers choosing Actions artifacts should select `Swallow-windows-x64-trial-…` from a fully successful workflow. `windows-preview-build-…` is intermediate output; `windows-preview-harness-…` contains test tools.
2. In PowerShell, calculate the ZIP hash and compare every character with the same filename in `SHA256SUMS`:

   ```powershell
   Get-FileHash -Algorithm SHA256 .\Swallow-0.1.5-beta.1-windows-x64-trial-unsigned.zip
   Get-Content .\SHA256SUMS
   ```

   The checksum checks file integrity, not developer identity. Also verify commit, version and Windows x64 target in `BUILD-INFO.json`.
3. If you used an earlier version, quit it and copy the entire `%LOCALAPPDATA%\Swallow` folder. **0.1.5 changes the learning database format; returning to 0.1.4 or earlier requires this copy.** Then right-click the ZIP and choose **Extract All**. Run `Swallow.exe` inside the extracted `Swallow` folder. Do not run from ZIP preview or move only the EXE; DLLs and PDF/OCR resources are required.
4. Start with the short sample below. Use real work material only after checking execution/storage policies.

This beta is **unsigned**. SmartScreen, app control, antivirus or company policy can block the app or `resources\native\swallow-speech.exe`. If blocked, check origin, hash and exact warning, and ask your IT administrator about permission. Disabling security features, bypassing execution policies and running as administrator are not installation steps. App and speech-helper approval may be separate.

## First checks

1. If needed, select **언어 설정 → 앱 표시 언어 → 영어** to switch to English. Choose **Read a sample**, read the source, select **Answer in my own words** and save a study note. See the [first-session walkthrough](../../README.en.md#your-first-study-session).
2. Import a small text PDF, check text/page rendering and save a PDF note.
3. Import a short Korean/English scanned PDF and compare OCR text with the original. Language data comes from the installed app, not a runtime download.
4. Start, pause, resume and stop read-aloud. Check each language if both voices are available.
5. Fully quit and reopen. Confirm documents, answers, study notes, PDF notes and page images persist.
6. For offline checks, test local reading/storage/PDF/OCR/speech. Public URL import needs internet, Ollama needs a separately running local server, and ChatGPT needs internet and eligible account permissions.

PDF limits are 256 MB per file, 600 pages and a 120-second import timeout (40 MB and 300 pages in 0.1.4 and earlier). The timeout does not promise processing of 600 scanned pages. Start with 1–2 pages and split larger scans. Encrypted/damaged PDFs are rejected. OCR can misread text, tables, formulas and layout; compare with the original.

## ChatGPT plan connection — beta

1. Open **AI connection → ChatGPT plan connection · Beta** and read/accept the data transfer, plan/credit usage, storage and account restriction notice.
2. Select **Continue with ChatGPT**, sign in and consent on OpenAI’s page in your default browser. You can deny consent or cancel login. If organizational policy blocks browser launch/local callback, consult IT.
3. Select a **· ChatGPT** model under **AI connection**, then request an explanation, feedback or translation draft. OpenAI determines eligibility, models and limits; access is not unlimited.
4. After restarting, use **Refresh ChatGPT models** to unlock the saved connection. Startup alone does not send AI requests. **Manage usage** opens permissions/limits; **Disconnect ChatGPT** requests remote revocation and removes local tokens.

Credentials use encrypted storage with Electron’s asynchronous Windows OS protection (DPAPI). This does not guarantee complete isolation from other programs running as the same Windows user. Sign in anew on another PC/user instead of copying credential files. If protection or storage permissions fail, connection stops. Learning SQLite/PDF files are not separately encrypted.

Swallow is free, but requests can consume plan allowance or credits permitted in your account. Reviews/split translations can make multiple requests per action. Misuse or terms violations can block app access or suspend/terminate an account. There is no Gemini/Claude connection, automatic paid-API fallback or account rotation. See [ChatGPT usage and recovery](chatgpt-beta.md) and [Privacy](../../PRIVACY.en.md).

## Read-aloud

Only local Windows System.Speech/SAPI5 voices are used, with no internet speech service or microphone recording. Not every voice in Windows Settings appears in SAPI5; OneCore-only voices may be unavailable.

If no voice appears, check device language/speech settings and organizational installation policy. Korean voice availability and actual audio playback depend on the PC. CI WAV synthesis does not verify speakers or Korean voice availability. Reading/storage still work without speech. Speed choices are approximated with Windows engine values; actual speed varies by voice.

## Storage and backup

Default storage is `%LOCALAPPDATA%\Swallow`; paste it into File Explorer’s address bar. Extracting a new app ZIP or moving its folder does not move these learning records. Learning data is not app-encrypted; only ChatGPT credentials have separate OS protection.

Fully quit the app and back up the whole data folder before replacement/removal. Copying one SQLite file can omit PDFs, backups and additional records. PDF copies, legacy files and backups may remain after document deletion. Verify backups before overwriting or removing data.

Developer tests can set an absolute `SWALLOW_DATA_DIR`. Do not test two app instances against one data folder.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| EXE will not open / policy blocks execution | Full ZIP extraction, checksum, Windows x64 target and organizational permission. |
| Missing DLL/PDF resources | Re-extract the original ZIP into a new local folder; do not copy only the EXE or download arbitrary DLLs. |
| PDF import fails | Size/page/encryption limits; retry a small valid PDF. Preserve existing data and record the error. |
| Scan times out | Split pages and retry. After cancellation, check original/existing records. |
| Read-aloud error | SAPI5 voices, audio output and helper execution restrictions. |
| ChatGPT login/encryption fails | Default browser, internet, local callback permission, Windows account protection and data-folder permissions. Do not copy other apps’ tokens. |
| ChatGPT limit/permission error | Check Manage usage and retry model refresh later. No automatic paid fallback occurs. |
| Save fails | Local permissions/free disk space for `%LOCALAPPDATA%\Swallow`; do not delete the DB before backing up. |

Report Windows/CPU/app versions, commit, exact error and reproduction steps. Do not attach real databases, PDFs, sources, answers or tokens. Updates require manually downloading and fully extracting a new ZIP.

## Developer packaging and verification

Use Windows x64 and **Node `>=24.22.1 <25`** (`.nvmrc`: `24.22.1`). npm/Electron and original license downloads are build-time network activity, separate from app runtime.

Native notices are pinned to the Windows canvas SBOM and Tesseract core revision. Skia, FreeType, HarfBuzz, image libraries, Tesseract, Leptonica and listed Rust notices are verified against fixed URLs/hashes and stored in `resources\licenses\native`. Download/hash failure stops packaging. Rust source archives are used only to read notices during build and then discarded; they are not shipped. `inventory.json` records sources/notices, not completed legal review. SBOMs may include build dependencies/other-platform alternatives; verify actual linkage and file notices for each distribution candidate.

```powershell
npm ci
npm run source:check
npm test
npm run package:win:x64
```

Output is under `artifacts/windows-preview/unsigned-…/`. The ZIP contains one top-level `Swallow` folder with `README-WINDOWS.txt`, `BUILD-INFO.json` and app files. Checksums, independent test harness and smoke results are outside the ZIP. Packaging does not upload, publish or start workflows.

To retest a ZIP, substitute actual paths:

```powershell
node scripts/test-packaged-windows.mjs --zip C:\build\Swallow.zip --fixtures C:\src\swallow\tests\fixtures\pdf --output C:\build\smoke
```

The second CI job downloads only the app ZIP and standalone harness without a source checkout. Node/Playwright run the harness, while app/PDF children receive only `System32` in `PATH`. The job checks install-folder write denial and blocks app/speech-helper network traffic through Windows Firewall, then tests PDF/OCR, SQLite, restart, WAV and UI. `--ci-restrictions` is for that isolated CI only; it restores ACLs/firewall rules/profiles afterward. It is not a procedure for changing user-PC permissions/firewalls.

### CI triggers and results

`Build and verify Windows x64 trial` runs for `main` pushes and opening/reopening/updating PRs targeting `main`. A branch push alone does not trigger it. **Run workflow** can manually verify a selected branch. Documentation changes also run both Windows jobs.

New commits cancel older runs for the same PR. Main pushes and manual runs use separate groups and do not cancel an in-progress check for the same event/ref. Each group keeps only its latest pending run, following [GitHub concurrency rules](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency).

PR checks use a temporary merge commit, so `BUILD-INFO.json` may differ from the PR head. PR artifacts are integration checks, not distribution approval. Choose a candidate only after checking the selected main/ref commit and whole-workflow success. Fork PRs may await approval; conflicting PRs need conflict resolution. See [GitHub PR event rules](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request).

Confirm both **build** and **clean-smoke** succeed in GitHub’s PR checks/Actions. With the optional GitHub CLI:

```sh
gh run list --workflow windows-preview.yml --branch main
gh run view <RUN-ID>
```

Identify whether dependency install, source checks, tests, packaging or independent smoke failed. Failed/cancelled/pending-approval runs are not successful candidates. Manual runs/reruns consume runner usage; diagnose before requesting another run.
