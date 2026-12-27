# ChatGPT plan connection beta

[한국어](../chatgpt-beta.md) · English · [Documentation](index.md)

Release date of the covered version: 2026-12-02. Applies to [Mac `v0.1.4-beta.1`](https://github.com/nemory-dev/swallow/releases/tag/v0.1.4-beta.1), [Windows `v0.1.4-windows-beta.1`](https://github.com/nemory-dev/swallow/releases/tag/v0.1.4-windows-beta.1) (both app version `0.1.4-beta.1`) and corresponding source. Public `0.1.0` installers do not include this feature. Both platforms are **betas**; this label does not imply signing, notarization or broader device support.

## Connection scope

| Provider | Basis recorded for this implementation | Included behavior |
| --- | --- | --- |
| ChatGPT | Official OAuth and subscription inference for free open-source local apps | Official browser login, requests and saved results inside Swallow |
| Gemini | Third-party reuse of Gemini CLI provider authentication tokens is restricted | Excluded |
| Claude | Third-party products need prior approval for Claude.ai subscription login/token use | Excluded |

Swallow does not provide manual copy-and-run flows for Gemini/Claude web apps. Ollama and learning without AI remain available. It does not collect ChatGPT passwords/cookies, copy another app’s tokens, reuse the old modified SDK or call private ChatGPT backends.

## Connect and use

1. Follow the [Windows installation guide](windows-preview.md#download-verify-and-open) or the [Mac installation guide](../../README.en.md#install-the-mac-dmg) to download, install, and open Swallow. For source runs, follow the [development setup](../../README.en.md#run-from-source). To switch to English, select **언어 설정 → 앱 표시 언어 → 영어**.
2. Open **AI connection → ChatGPT plan connection · Beta** and read/accept the external transfer, usage, storage and account restriction notice.
3. Select **Continue with ChatGPT**. Sign in and permit plan usage yourself on OpenAI’s page in the default browser. You may deny consent or cancel login in the app.
4. After the initial usage notice, explicitly select a model marked **· ChatGPT** under **AI connection**. Request an explanation, feedback or translation draft. Models come from the official account-specific list.
5. After restarting, use **AI connection → Refresh ChatGPT models** to unlock the saved connection. Startup alone makes no automatic external request. To reauthenticate an existing account, select its saved connection; registrations/workspaces with the same email remain separate connections.
6. **Manage usage** opens ChatGPT usage/permissions. **Disconnect ChatGPT** attempts remote session revocation and deletes local tokens. If remote revocation is unconfirmed, revoke Swallow directly in ChatGPT settings too.

OpenAI determines eligible accounts, plans, workspaces, regions, models and limits. No plan is promised unconditional or unlimited access. Swallow is free, but requests can use plan allowance or credits permitted in ChatGPT settings. Limit errors do not trigger account rotation, paid-API fallback or credit purchases.

## Data and account restrictions

Selected source passages, necessary preceding context, questions, answers and instructions are sent to OpenAI. Explanation review and translation splitting/regeneration can produce multiple requests per action. PDF translation sends extracted text, not page images. In the current `main` source (next beta), a figure question can include one crop that you approve; published builds up to 0.1.4 send no images. The selected model must support image input. Compare AI results with the original.

Credentials are handled only in the Electron main process and saved in an OS-protected encrypted file. Authentication/encryption failure stops the connection. User-requested OS key-store access is asynchronous with a 30-second wait limit. Replacing an unsigned/ad-hoc Mac beta may trigger another Keychain prompt; you decide whether to approve. Starting the app or learning without AI does not request Keychain access.

Windows uses asynchronous DPAPI protection against other Windows users, not complete isolation from apps running as the same user. Do not copy credentials to another PC/user; sign in there instead. Learning SQLite/PDF files are not separately encrypted. See [Privacy](../../PRIVACY.en.md) for transfer, storage and deletion details.

**Terms violations or misuse may cause OpenAI to block app access or suspend/terminate an account.** An official connection does not guarantee continued or unlimited use. The provider documentation recorded for this integration warned against third-party Gemini CLI OAuth/backend reuse; Swallow did not adopt that approach. It also does not treat arbitrary third-party Claude subscription-token reuse as permitted. These exclusions are implementation decisions, not a guarantee that provider terms will remain unchanged.

## Troubleshooting

| Symptom | Recovery |
| --- | --- |
| Signed in without plan usage permission | Select the same saved connection, accept the notice and reconnect. Requests require plan usage authorization. |
| Login cancelled/timed out | Check browser/app state and start a new login. Do not reuse old callbacks/codes. |
| No models or selected model disappeared | Refresh and explicitly select from the current list. No provider fallback occurs. |
| Limit, region or permission error | Check usage/access. Do not retry indefinitely or rotate accounts. |
| Encrypted storage failure | On Mac, decide whether to allow Keychain access and retry **Refresh ChatGPT models**. Check OS account protection and folder permissions; reconnect. Restart if storage continues to fail. Never send credential files to others. |
| Partial output then failure | Output without a completion event is not saved as a new result. Existing sources, answers and notes remain. |
| Remote revocation unconfirmed after disconnect | Local tokens are removed. Revoke Swallow directly in ChatGPT settings. |

## Implementation and verification limits

The implementation checks OAuth PKCE/state/nonce, JWT signature/issuer/audience/expiry/user identity, preserves issued client/stable host identifiers, stores encrypted data atomically, serializes refresh and handles limits/cancellation. Model/inference requests use official `/v1/models` and `/v1/responses` endpoints with `store:false` and streaming completion checks. Raw authentication errors/tokens are not sent to the UI. JWT verification uses MIT-licensed `jose`.

For the 0.1.4-beta.1 automated tests, packages and synthetic authentication checks on each platform, see the release’s VERIFICATION report (Korean) and `BUILD-INFO.json`. Synthetic authentication/response tests are separate from real account use. **Real OpenAI account login, inference and web search, Mac Keychain recovery, physical audio playback, individual usage deductions and real server revocation remain unverified for this release.** Real-account results from earlier Mac versions are not counted as verification of this installer; the limits above apply equally to English users.

For development checks, use Node `>=24.22.1 <25` and [the contribution setup](../../CONTRIBUTING.en.md):

```sh
npm run check
npm run source:check
node scripts/test-chatgpt-ui.mjs
node scripts/test-ollama-ui.mjs
npm run make:mac:arm64
```

## Official references

These are the references recorded for the integration. Provider terms and availability can change; review the linked terms before connecting.

- OpenAI: [Free open-source app subscription use](https://developers.openai.com/siwc/token-sharing-open-source), [sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in), [accounts/refresh/revocation](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions), [models/inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference), [error recovery](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery), [UI guidelines](https://developers.openai.com/siwc/ui-ux-guidelines), [connection terms](https://openai.com/policies/sign-in-with-chatgpt-terms/), [terms of use](https://openai.com/policies/terms-of-use/).
- Google: [Gemini CLI FAQ](https://geminicli.com/docs/resources/faq/), [terms/privacy and third-party restrictions](https://geminicli.com/docs/resources/tos-privacy/).
- Anthropic: [legal/authentication restrictions](https://code.claude.com/docs/en/legal-and-compliance), [Agent SDK authentication](https://code.claude.com/docs/en/agent-sdk/overview), [programmatic execution](https://code.claude.com/docs/en/headless). Redistribution/embedding of the original Claude Code binary is separate from permission for third-party subscription login. These references were not treated as approval for arbitrary subscription automation in Swallow.
