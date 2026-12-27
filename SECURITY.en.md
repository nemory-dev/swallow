# Reporting security vulnerabilities

[한국어](SECURITY.md) · English · [Documentation](docs/en/index.md)

Maintainer: **nemory**. Report vulnerabilities privately to **nemory.dev@gmail.com**. The same address handles general and privacy questions. Do not publish detailed vulnerability reproductions in issues or pull requests.

## What to include

- Source revision or app version, OS/CPU and whether you used a development run or packaged app.
- Affected feature, minimal reproduction steps, expected and actual results.
- Conditions required for exploitation and potential user impact.
- Synthetic reproduction data and sanitized diagnostics.

Do not send passwords, OAuth tokens, session cookies, credential files, real learning databases/sources/answers/PDFs, private keys or certificates. Remove emails, personal paths and learning content from screenshots/logs. If sensitive material appears necessary, first explain the issue without it and agree on a safe transfer method.

## Handling and support scope

The repository and Mac `0.1.5-beta.1` and Windows `0.1.4-beta.1` installers are public betas. We prioritize the latest public beta and `main`; reports about older versions are welcome when the version is identified. Separate security patches for every old version and long-term support are not promised. Follow the [README](README.en.md) to back up learning data and update manually.

Reports are assessed for reproducibility, user impact and exploitation conditions. Mitigation/fixes and verification precede coordination with the reporter about disclosure. There is no promised response deadline, fix deadline or bounty.

If a token has been exposed, check revocation in the provider’s account settings. Deleting local documents or Git files does not remove remote authorization, history or backups. Do not delete other apps’ credentials or user material.

Current scope includes learning without AI, local Ollama, optional official ChatGPT login/plan requests and OS-protected credential storage. The old modified subscription SDK and Gemini/Claude connections are excluded. Previous learning/credential data is not arbitrarily deleted. See the [README](README.en.md) for supported behavior and the [privacy notice](PRIVACY.en.md) for deletion limits.
