# Contributing

[한국어](CONTRIBUTING.md) · English · [Documentation](docs/en/index.md)

Swallow’s independently authored code and documentation use the [MIT license](LICENSE). Third-party code, fonts and brands retain their own terms. Submit only material you created or are authorized to contribute and license. Do not include employer materials, paid documents, real users’ learning data or credentials. There is no separate CLA or copyright assignment requirement.

## Development setup

Use **Node.js 24 LTS, `>=24.22.1 <25`**. `.nvmrc` pins `24.22.1`; keep the project declarations in `package.json` and the lockfile consistent. Node 22/25/26 are unsupported even if npm only warns. Do not rewrite dependencies’ own engine declarations.

macOS requires Apple Silicon and targets macOS 15.0+. The tested environment is macOS 15.6.1 on Apple Silicon with full Xcode installed. Other macOS versions, Intel Macs and a clean Command Line Tools-only machine are unverified. Git and the Swift compiler are needed for the PDF helper; follow the [README setup](README.en.md#run-from-source).

Windows x64 development follows the [Windows guide](docs/en/windows-preview.md#developer-packaging-and-verification). Record Windows Server CI results separately from real Windows 11 device, speech and execution-policy checks.

In a new work folder:

```sh
git clone https://github.com/nemory-dev/swallow.git
cd swallow
node --version        # >=24.22.1 and <25
npm --version
xcrun --find swiftc   # macOS
npm ci
npm run dev
```

In an existing checkout, check your tools and run `npm ci` there. If nvm is installed, `nvm install` and `nvm use` select `.nvmrc`. Dependencies need network access. Electron 44 may download its binary on first execution; run `npx install-electron --no` after `npm ci` to download it in advance.

`npm run dev` builds and opens the app with a server on `127.0.0.1:5173`. Renderer edits reload; restart for `electron/`, `src/shared/` and `src/learning/` changes. Quit the Mac app with `⌘Q` and stop the server with `Ctrl+C`. For a first session use `npm start` without a development server. `npm run preview` uses separate browser storage and excludes desktop AI generation/PDF import. Do not run `dev` and `preview` on the same port. `npm run build` does not create an installer. Real AI accounts, tokens and models are not required for development checks.

Current public source and the Mac 0.1.5 and Windows 0.1.4 betas include learning without AI, local Ollama and optional official ChatGPT plan connection, using an independently implemented OAuth flow and an official sign-in button asset. They exclude the old modified subscription SDK and Gemini/Claude connections. Review usage/redistribution terms and data flow before introducing providers. See the [ChatGPT guide](docs/en/chatgpt-beta.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

## From an issue to a pull request

Documentation corrections, translations and reproducible bug fixes are welcome. Search existing [issues](https://github.com/nemory-dev/swallow/issues) and [PRs](https://github.com/nemory-dev/swallow/pulls) first. Discuss large features, dependencies and data-structure changes in an issue before implementation. Follow the [code of conduct](CODE_OF_CONDUCT.md#english).

1. Use a [bug report or feature request template](https://github.com/nemory-dev/swallow/issues/new/choose). Include OS/CPU/app version, reproduction steps and expected/actual behavior with synthetic examples. Report vulnerabilities [privately](SECURITY.en.md).
2. **Fork** the repository on GitHub and clone your fork. Replace `YOUR_GITHUB_USERNAME` below. In an existing checkout, check `git status --short` and preserve current work.

   ```sh
   git clone https://github.com/YOUR_GITHUB_USERNAME/swallow.git
   cd swallow
   git switch -c docs/short-description
   ```

3. Make a focused change and run the checks below. Choose a descriptive branch name. Update Korean and English documentation together for supported versions, commands, data handling and verification limits. Add public documents to both [indexes](docs/en/index.md) and the explicit list in `scripts/prepare-public-source.mjs`; do not export entire private planning directories.
4. Review `git diff` and `git status --short`. Stage and commit only the files you intend to submit, then push your branch to your fork. Open a PR against `nemory-dev/swallow:main`. Fill in its purpose, related issue, validation, omitted checks and data impact.
5. Review feedback and GitHub checks. Verify both Windows CI jobs, `build` and `clean-smoke`, while distinguishing CI from device/account tests. Fork PRs may await workflow approval. Documentation changes also trigger CI.

## Changes and validation

1. Read relevant code, tests and repository guidance. Preserve unrelated work and keep changes small.
2. Cover relevant normal, empty/invalid-input, save-failure, cancellation, timeout and permission cases with synthetic fixtures. Never use a personal learning database or credentials in tests.
3. Run existing project commands:

   ```sh
   npm test
   npm run typecheck
   npm run build
   npm run source:check
   ```

   `npm run check` combines tests and build. There is no separate lint script.
4. Read each `scripts/test-*-ui.mjs` prerequisite. Record missing devices/tools/permissions and failed checks. Build success does not establish real-model behavior, packaged execution, signing, notarization or store approval.
5. Describe purpose, scope, commands/results, untested areas and user-data impact. Explain compatibility for schema, public API and build changes.

Do not add tests that automatically install servers, download models, call external AI, change accounts or deploy. Local-model failures must not silently switch to subscriptions or paid APIs. Keep source text, answers and tokens out of external errors/logs.

## UI verification setup

Playwright `1.64.1` is a locked development dependency installed by `npm ci`. It is used by Electron UI scripts, not by app features. No separate installation or lockfile edit is needed.

From the repository root with supported Node:

```sh
npm ci
npm run build
(for flow in study folders update ollama i18n translation pdf; do
  node "scripts/test-${flow}-ui.mjs" || exit 1
done)
node scripts/test-chatgpt-ui.mjs
```

Set `SWALLOW_PLAYWRIGHT_MODULE` to an absolute `playwright/index.mjs` path only if you need a separate tool installation. Scripts use the project’s Electron binary, temporary storage and synthetic AI/OAuth/update responses. Real AI accounts are unnecessary. GUI, localhost, PDF/OCR permissions and installed macOS voices affect execution. Record tool versions, commands and failures/unavailable checks. Do not equate synthetic checks with real model quality, accounts, Keychain or signed installers.

## macOS packaging verification

Packaging supports macOS 15+ / arm64 / supported Node 24. The locked Electron Packager/ASAR tools are development dependencies, not app contents. DMGs use macOS `hdiutil`.

```sh
npm run check
npm run make:mac:arm64
```

Each run creates a new output directory under `artifacts/macos/`. Staging includes renderer/Electron builds, locked runtime dependencies and notices. It excludes source, tests, internal reports, Git history, user data and development tools. The Swift PDF helper is outside ASAR at `Contents/Resources/native/swallow-pdf`; packaged code resolves it from `process.resourcesPath`. Development uses `dist-electron/native/swallow-pdf`. Packages ignore `SWALLOW_DEV_URL` and open the bundled interface.

The app/helper target macOS 15.0, which is not a substitute for testing that OS. A certificate-free **ad-hoc signature** seals code/resources. It does not establish Developer ID, notarization or developer identity. Packaging does not search for Keychain certificates, use provisioning profiles/Apple timestamps/notarization, or grant extra entitlements. Signing or `codesign --verify --deep --strict` failure stops DMG generation. The `unsigned` filename reflects the absence of Developer ID signing/notarization.

Packaging does not upload, publish or generate an update feed. Resource integrity and Gatekeeper developer trust are separate. Do not describe `spctl` rejection of an ad-hoc build as notarization success. Follow the [installation guidance](README.en.md#macos-security-warnings) and separately verify downloaded-copy approval, first launch and restart. Publication requires a separate final decision.

### Gatekeeper testing and data isolation

Pass `SWALLOW_DATA_DIR` to the process that actually starts the app. Finder or System Settings **Open Anyway** may relaunch it without a previous terminal’s environment variable. This happened during testing and opened the default data store. Merely copying the app to a test folder does not isolate learning data.

On a Mac with real records, fully quit all app instances and back up the entire data folder first. Use a separate macOS user or VM for tests that must never open the default store. If app-specific approval launches the app, quit it without editing, then launch the same approved test copy as follows. Replace the paths with real absolute paths:

```sh
swallow_test_app="/absolute/copied/Swallow.app"
swallow_test_data="/absolute/test-user-data"
mkdir -p "$swallow_test_data"
/usr/bin/open -n -a "$swallow_test_app" --env "SWALLOW_DATA_DIR=$swallow_test_data"
```

Before entering synthetic data, verify both the new process’s `SWALLOW_DATA_DIR` and its open `library.sqlite` path. `open` exiting with code 0 does not prove launch or isolation. Security-warning inspection and app-specific approval are separate steps; this command does not bypass Gatekeeper.

### Verify the generated app

With Playwright installed, substitute the actual package path:

```sh
npm run test:packaged-ui -- /absolute/path/to/Swallow.app "$PWD/tests/fixtures/pdf"
```

This opens the packaged app three times with temporary data, an unrelated working directory and empty `PATH`. It checks study/answer/note persistence, restart, PDF import/rendering, Korean/English OCR and PDF notes without real Ollama calls. The test harness needs Node/Playwright; the app itself does not use external Node/Swift commands.

To check execution without the original build source path, package from a **separate temporary source copy**, copy the app/PDF fixtures outside it and rename only that temporary source folder. Pass its old path as the third argument. Do not move/delete your active checkout or user data.

```sh
npm run test:packaged-ui -- /absolute/copied/Swallow.app /absolute/copied/pdf-fixtures /absolute/old-temporary-source-path
hdiutil verify /absolute/path/to/Swallow-0.1.5-beta.1-macOS-arm64-unsigned.dmg
```

Use the actual output filename. Other devices/macOS 15.0, signing/notarization, downloaded-copy Gatekeeper, version replacement and publication status remain separate checks.

## Contact and security

For contribution/privacy questions contact **nemory.dev@gmail.com**. Send vulnerabilities privately through the [security process](SECURITY.en.md), never with real credentials or learning data in a public issue/PR. See the [README](README.en.md), [privacy notice](PRIVACY.en.md) and [third-party notices](THIRD_PARTY_NOTICES.md) for current scope.
