# Windows x64 베타 실행 안내

한국어 · [English](en/windows-preview.md) · [문서 목차](index.md)

**[Windows 베타 ZIP 다운로드](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/Swallow-0.1.5-beta.1-windows-x64-trial-unsigned.zip)** · [체크섬](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/SHA256SUMS) · Windows 11 / Intel·AMD x64 · 모든 기능 무료 · 회원가입 불필요

이 문서는 앱 버전 `0.1.5-beta.1`의 Windows x64 ZIP 베타 실행 절차입니다. 학습 화면·번역·공유 응답·질문 노트와 선택적 외부 검색, ChatGPT 공식 구독 연결을 포함하며 파일명에는 기존 패키징 표기인 `trial-unsigned`가 남아 있습니다. 정확한 소스 commit은 릴리스의 `BUILD-INFO.json`, Windows CI 및 합성 인증 시험 범위는 `VERIFICATION-Windows-ko.md`를 확인하세요. **이 버전의 실제 Windows PC·ChatGPT 계정 로그인·스피커/헤드폰 청취는 미확인**입니다. 이전 `0.1.0`의 Windows 25H2 장비 결과를 새 버전의 통과로 계산하지 않습니다. 다른 장비·배율·회사 실행 정책까지 보장하지 않습니다.

## 준비 사항

- Windows 11, Intel/AMD x64 PC와 사용자가 쓸 수 있는 로컬 폴더가 필요합니다. Windows ARM64·32비트는 이번 시험 대상이 아닙니다.
- ZIP 전체를 해제할 공간이 필요합니다. 짧은 로컬 경로를 사용하세요. 예: `C:\Users\사용자\Apps\Swallow`.
- 실행에 Node.js·npm·소스 코드·Python·Swift·별도 OCR 도구는 필요하지 않습니다. Ollama는 로컬 AI 기능을 사용할 때만 별도로 준비합니다.
- 회사 PC에서는 조직의 실행·자료 처리 정책을 따르세요. AI 없이 로컬 학습을 사용할 수 있습니다. ChatGPT 연결을 선택하면 필요한 원문·질문·답안이 OpenAI로 전송되므로 먼저 조직의 자료 처리 정책을 확인하세요.

## 파일 확인과 실행

1. 공식 [`Swallow-0.1.5-beta.1-windows-x64-trial-unsigned.zip`](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/Swallow-0.1.5-beta.1-windows-x64-trial-unsigned.zip), [`SHA256SUMS`](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/SHA256SUMS), [`BUILD-INFO.json`](https://github.com/nemory-dev/swallow/releases/download/v0.1.5-windows-beta.1/BUILD-INFO.json)을 같은 폴더에 받습니다. `Source code (zip)`은 앱 설치 파일이 아닙니다. 개발자 검증용 GitHub Actions artifact를 받는 경우에는 **전체 workflow가 성공한 실행의 `Swallow-windows-x64-trial-…`**를 선택합니다. `windows-preview-build-…`는 중간 검증용이고, `windows-preview-harness-…`는 시험 도구입니다.
2. PowerShell에서 파일명이 일치하는지 확인하고 다음 명령으로 해시를 구합니다. `SHA256SUMS`의 같은 파일명 행과 모든 문자가 같아야 합니다.

   ```powershell
   Get-FileHash -Algorithm SHA256 .\Swallow-0.1.5-beta.1-windows-x64-trial-unsigned.zip
   Get-Content .\SHA256SUMS
   ```

   체크섬은 파일이 전달 중 바뀌었는지 비교하는 값이며, 개발자 신원을 보증하는 코드 서명은 아닙니다. `BUILD-INFO.json`의 commit·버전·Windows x64 대상도 확인합니다.
3. 이전 버전을 쓰고 있었다면 앱을 종료하고 `%LOCALAPPDATA%\Swallow` 폴더 전체를 복사해 둡니다. **0.1.5는 학습 DB를 새 형식으로 바꿉니다. 0.1.4 이하로 되돌아가려면 업데이트 전에 복사한 데이터 폴더가 필요합니다.** 그다음 ZIP 우클릭 → **모두 압축 풀기**로 전체를 해제합니다. 해제된 `Swallow` 폴더 안의 `Swallow.exe`를 실행합니다. ZIP 미리보기 안에서 실행하거나 EXE만 다른 폴더로 옮기면 필요한 DLL·PDF/OCR 자원을 찾지 못합니다.
4. 처음에는 아래의 짧은 예제로 확인합니다. 실제 업무 자료는 실행·저장 정책을 확인한 뒤 사용하세요.

이 시험판은 **코드 서명이 없습니다**. SmartScreen, 앱 제어, 백신, 회사 정책이 앱이나 `resources\native\swallow-speech.exe`의 실행을 막을 수 있습니다. 차단되면 파일 출처·체크섬·오류 문구를 확인하고 IT 담당자에게 허용 여부를 문의하세요. 보안 기능 해제, 실행 정책 우회, 관리자 실행은 설치 절차에 포함하지 않습니다. 앱 실행 허용과 음성 helper 실행 허용은 별개일 수 있습니다.

## 첫 확인 순서

1. 앱의 **예제 읽어보기**로 짧은 예제를 엽니다. **내 말로 답하기**로 답변을 적고 요점노트를 저장합니다.
2. 텍스트 PDF를 가져와 본문과 페이지 이미지를 확인하고, PDF 메모를 저장합니다.
3. 한국어·영어가 포함된 짧은 스캔 PDF를 가져와 OCR 텍스트를 원본과 대조합니다. 추출과 OCR은 설치본의 로컬 자원을 사용하며 언어 데이터를 실행 중 다운로드하지 않습니다.
4. 읽어 주기를 시작하고 일시정지·계속·중지를 확인합니다. 한국어와 영어 음성이 모두 보이면 언어별로 시험합니다.
5. 앱을 완전히 종료한 뒤 다시 열어 문서·답변·요점노트·PDF 메모와 이미지가 남아 있는지 확인합니다.
6. 오프라인 사용을 확인하려면 앱의 로컬 읽기·저장·PDF/OCR·음성을 시험합니다. 공개 웹 문서 가져오기에는 인터넷이 필요하고, Ollama AI에는 별도로 실행 중인 로컬 Ollama가, ChatGPT 구독 연결에는 인터넷과 사용 가능한 계정 권한이 필요합니다.

PDF는 파일당 256MB, 최대 600쪽 제한이 있습니다(0.1.4 이하는 40MB·300쪽). 가져오기 시간 제한은 120초이며, 이는 600쪽 스캔 처리를 보장하는 시간이 아닙니다. 스캔은 문자 인식에 시간이 걸리므로 먼저 1~2쪽으로 시험하고 큰 파일은 나눠 주세요. 암호화·손상된 PDF는 거절합니다. OCR은 글자·표·수식·배치가 틀릴 수 있으므로 원본과 비교하세요.

## ChatGPT 구독 연결 — 베타

1. 상단 **AI 연결 → ChatGPT 구독 연결 · 베타**에서 외부 전송·구독 사용량/허용 크레딧·저장·계정 제한 안내를 읽고 동의합니다.
2. **Continue with ChatGPT**를 누르고 기본 브라우저의 공식 OpenAI 페이지에서 직접 로그인·허용합니다. 거절하거나 앱에서 **로그인 취소**를 누를 수 있습니다. 로컬 callback·브라우저 실행이 회사 정책에 막히면 IT 담당자에게 문의하세요.
3. **AI 연결**에서 `· ChatGPT` 모델을 선택한 뒤 설명·피드백·번역 초안을 요청합니다. 실행 자격·모델·한도는 OpenAI가 결정하며 무제한 사용을 보장하지 않습니다.
4. 재시작 후 **AI 연결 → ChatGPT 모델 확인**으로 저장된 연결을 엽니다. 앱 시작만으로 외부 AI 요청을 보내지 않습니다. **사용량 관리**에서 권한·한도를 확인하고 **ChatGPT 연결 해제**로 원격 철회·로컬 토큰 삭제를 요청합니다.

Windows 인증정보는 Electron의 비동기 OS 보호(DPAPI)를 사용하는 암호화 파일로 저장합니다. 같은 Windows 사용자로 실행되는 다른 프로그램에 대한 완전한 격리는 보장하지 않습니다. 다른 PC/사용자에게 인증 파일을 복사하지 말고 그 환경에서 새로 로그인하세요. 보호 기능이나 저장 권한을 사용할 수 없으면 연결을 중단합니다. SQLite·PDF 학습 자료는 별도로 암호화하지 않습니다.

Swallow는 무료지만 ChatGPT 요청은 기존 구독 허용량 또는 계정에서 허용한 크레딧을 사용할 수 있습니다. 설명 후 검토·번역 분할로 한 동작에 여러 요청이 생길 수 있습니다. 약관 위반·오남용 시 앱 차단이나 계정 정지·종료 위험이 있습니다. Gemini·Claude 연결, 자동 유료 API 전환·계정 순환은 제공하지 않습니다. 상세 전송·사용량·복구 절차는 [ChatGPT 베타 안내](https://github.com/nemory-dev/swallow/blob/main/docs/chatgpt-beta.md)를 확인하세요.

## 읽어 주기

Windows의 로컬 System.Speech/SAPI5 음성만 사용합니다. 인터넷 음성 서비스나 마이크 녹음은 사용하지 않습니다. Windows 설정에 보이는 모든 음성이 SAPI5 목록에 표시되는 것은 아니며, OneCore 전용 음성은 앱에 보이지 않을 수 있습니다.

음성이 없으면 기기의 언어·음성 설정과 조직의 설치 정책을 확인하세요. 한국어 음성 설치 여부와 실제 재생은 PC마다 다릅니다. CI의 WAV 합성 성공은 스피커 출력이나 한국어 음성 가용성을 뜻하지 않습니다. 음성을 사용할 수 없어도 문서 읽기·저장 기능은 계속 사용할 수 있습니다.

읽기 속도 선택은 Windows 음성 엔진의 속도 값에 근사해 적용합니다. 실제 빠르기는 설치된 음성마다 다를 수 있습니다.

## 저장 위치와 백업

기본 저장 위치는 `%LOCALAPPDATA%\Swallow`입니다. 파일 탐색기 주소창에 이 경로를 붙여 넣으면 열립니다. ZIP을 새로 풀거나 앱 폴더를 옮겨도 학습 자료는 이 별도 위치에 남습니다. 학습 자료는 앱 자체에서 암호화하지 않습니다. ChatGPT 인증정보만 별도 OS 보호를 사용합니다.

백업할 때는 앱을 완전히 종료하고 `Swallow` 데이터 폴더 전체를 별도 보관하세요. SQLite DB 하나만 복사하면 PDF 원본·백업·추가 기록을 놓칠 수 있습니다. PDF 원본·legacy 파일·백업은 문서 삭제 후에도 남을 수 있습니다. 데이터를 삭제하거나 덮어쓰기 전에 백업을 확인하세요.

개발자 시험에서만 절대 경로의 `SWALLOW_DATA_DIR`로 저장 위치를 바꿀 수 있습니다. 두 앱을 같은 데이터 폴더로 동시에 시험하지 마세요.

## 문제를 만났을 때

| 증상 | 확인 방법 |
| --- | --- |
| EXE가 열리지 않음·보안 정책 차단 | ZIP 전체 해제, 체크섬, Windows x64 여부, 조직의 실행 허용 정책 확인 |
| DLL·PDF 자원 누락 | EXE만 복사하지 않았는지 확인하고 원본 ZIP을 새 로컬 폴더에 다시 해제. 임의 DLL 다운로드는 하지 않음 |
| PDF 가져오기 실패 | 256MB·쪽 수·암호 여부 확인. 작은 정상 PDF로 재시험. 기존 자료는 보존하고 오류 문구 확인 |
| 스캔 처리 시간 초과 | 페이지를 나누어 재시도. OCR 처리 중 취소 후 원본과 기존 자료 확인 |
| 읽어 주기 오류 | SAPI5 음성 가용성, 오디오 출력, helper 실행 차단 확인 |
| ChatGPT 로그인/암호화 실패 | 기본 브라우저·인터넷·로컬 callback 허용·Windows 계정 보호·저장 폴더 권한 확인. 다른 앱 토큰이나 인증 파일 복사 금지 |
| ChatGPT 한도/권한 오류 | 사용량 관리에서 권한·한도를 확인하고 나중에 모델 확인 재시도. 자동 과금 전환 없음 |
| 저장 실패 | `%LOCALAPPDATA%\Swallow`의 로컬 저장 권한과 디스크 공간 확인. 백업 전 DB 삭제 금지 |

문의를 전달할 때는 Windows 버전·CPU·앱 버전·commit·오류 문구·재현 순서를 적으세요. 개인 DB, PDF, 학습 원문, 답안, 토큰은 첨부하지 마세요. 자동 업데이트는 제공하지 않으며 새 ZIP을 수동으로 받아 전체 해제하는 방식입니다.

## 개발자 패키징과 검증

Windows x64 / Node 24.22.1 이상(25 미만)에서 저장소의 고정 의존성을 설치한 뒤 실행합니다. 빌드 중 npm/Electron·원문 라이선스를 받는 네트워크 사용은 설치본의 실행 중 동작과 별개입니다.

네이티브 고지는 정확한 Windows canvas SBOM과 Tesseract core 소스의 고정 revision에 맞춰 준비합니다. Skia·FreeType·HarfBuzz·이미지 라이브러리·Tesseract·Leptonica 및 SBOM의 Rust 구성요소 원문을 고정 URL/체크섬으로 검증해 `resources\licenses\native`에 보존합니다. 원문을 받을 수 없거나 해시가 다르면 패키징은 중단됩니다. Rust 원본 archive는 빌드 중 고지만 읽고 폐기하며 설치본에 소스 archive를 넣지 않습니다. `inventory.json`은 확보한 원문과 출처의 기록이며 법적 검토 완료를 뜻하지 않습니다. SBOM에는 빌드 의존성·다른 플랫폼 대안이 함께 기록될 수 있어 실제 링크 범위와 파일별 추가 고지는 각 배포 후보에서 별도로 확인해야 합니다.

```powershell
npm ci
npm run source:check
npm test
npm run package:win:x64
```

결과는 `artifacts/windows-preview/unsigned-…/` 아래에 생성됩니다. ZIP 안에는 최상위 `Swallow` 폴더 하나, `README-WINDOWS.txt`, `BUILD-INFO.json`과 앱 전체 파일이 들어갑니다. 체크섬·독립 시험 하네스·smoke 결과는 ZIP 밖에 생성됩니다. 패키징 명령은 GitHub 업로드·릴리스 공개·workflow 실행을 하지 않습니다.

별도 ZIP을 다시 시험할 때는 실제 출력 경로로 바꾸어 실행합니다.

```powershell
node scripts/test-packaged-windows.mjs --zip C:\build\Swallow.zip --fixtures C:\src\swallow\tests\fixtures\pdf --output C:\build\smoke
```

CI의 두 번째 job은 소스를 checkout하지 않고 앱 ZIP과 별도 하네스만 받습니다. 테스트 도구용 Node·Playwright는 사용하지만 앱과 PDF 자식에는 `System32`만 PATH로 전달합니다. 설치 폴더 쓰기 거절을 실제 검사하고, `Swallow.exe`와 음성 helper의 외부 통신을 Windows Firewall로 차단한 뒤 PDF/OCR·SQLite·재실행·WAV·UI를 시험합니다. `--ci-restrictions`는 이 격리된 CI에서만 사용하며 끝나면 ACL·방화벽 규칙과 프로필을 복구합니다. 사용자 PC의 권한·방화벽을 변경하는 절차가 아닙니다.

### CI 자동 실행과 결과 확인

`Build and verify Windows x64 trial`은 `main` push와 `main` 대상 PR의 생성·재오픈·커밋 갱신 때 실행됩니다. 작업 브랜치의 push만으로는 실행하지 않아 같은 변경의 push·PR 중복 실행을 피합니다. Actions의 **Run workflow**로 선택한 브랜치를 수동 검증할 수도 있습니다. 자동 실행은 문서 변경도 포함하며, 한 번의 전체 검증에 Windows runner 두 job을 사용합니다.

같은 PR에 새 커밋이 올라오면 이전 실행을 취소하고 최신 변경을 검증합니다. `main` push와 수동 실행은 별도 그룹을 사용하며, 같은 이벤트·ref의 진행 중 검사는 취소하지 않습니다. 그룹마다 대기 실행은 최신 한 개만 유지하므로 연속 요청 시 이전 대기 실행은 취소될 수 있습니다. [GitHub concurrency 규칙](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)을 따릅니다.

PR 검증은 PR과 대상 브랜치를 합친 임시 merge commit을 checkout하므로 `BUILD-INFO.json`의 commit이 PR head와 다를 수 있습니다. PR artifact는 통합 검증용이며 일반 배포 승인이 아닙니다. 전달할 후보는 `main` 또는 명시적으로 선택한 ref의 전체 workflow 성공과 commit을 확인한 뒤 선택하세요. fork PR은 저장소 정책에 따라 실행 승인 대기가 생길 수 있고, 충돌한 PR은 충돌을 해결해야 검증됩니다. [GitHub PR 이벤트 규칙](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request)을 참고하세요.

GitHub의 PR 검사 또는 Actions 화면에서 **build**와 **clean-smoke**가 모두 성공했는지 확인합니다. CLI로 `main` 실행 목록을 조회할 수도 있습니다.

```sh
gh run list --workflow windows-preview.yml --branch main
gh run view <실행-ID>
```

실패한 job의 로그에서 의존성 설치·source 검사·테스트·패키징·독립 smoke 중 어느 단계가 실패했는지 먼저 확인하세요. 실패·취소·승인 대기 결과를 성공한 후보로 사용하지 않습니다. 수동 실행·재실행도 runner 사용량을 늘리므로 오류 원인을 확인한 뒤 필요한 실행만 요청하세요.
