# 기여 안내

한국어 · [English](CONTRIBUTING.en.md) · [문서 목차](docs/index.md)

Swallow의 자체 작성 코드와 문서는 [MIT 라이선스](LICENSE)를 따릅니다. 제3자 코드·폰트·브랜드는 별도 조건을 유지합니다. 본인이 작성했거나 제출·라이선스할 권한이 있는 변경만 기여해 주세요. 타인 코드, 회사 자료, 유료 문서, 실제 사용자 학습 데이터와 인증 정보를 포함하지 마세요. 별도 CLA나 저작권 양도를 요구하지 않습니다.

## 현재 개발 실행

지원하는 개발용 Node 버전은 **24 LTS (`>=24.22.1 <25`)**입니다. `package.json`·lockfile의 프로젝트 선언과 `.nvmrc`를 함께 맞춥니다. Node 22·25·26은 지원 범위가 아니며, npm이 경고만 출력하더라도 Node 24.22.1 이상(25 미만)으로 전환한 뒤 작업하세요. 의존성 자체의 `engines` 범위는 해당 패키지의 선언이므로 일괄 수정하지 않습니다.

macOS 앱과 Swift PDF helper의 최소 대상은 macOS 15.0 / Apple Silicon (arm64)이며, 실제 확인한 환경은 macOS 15.6.1 / Apple Silicon입니다. macOS 15.0 기기·다른 macOS 버전·Intel Mac은 아직 검증하지 않았습니다. Git과 Swift PDF helper 빌드를 위한 Xcode Command Line Tools가 필요합니다. 도구가 없다면 [README의 준비 절차](README.md#소스로-실행하기--개발자용)를 따르세요. 현재 검증 기기는 Xcode 전체 설치 환경이며 Command Line Tools만 설치한 환경은 별도 확인이 필요합니다.

Windows 11 x64 시험판의 별도 빌드·패키지 검증 절차는 [Windows 안내](docs/windows-preview.md#개발자-패키징과-검증)를 따릅니다. Windows CI의 Server 검증과 실제 Windows 11 기기의 음성·실행 정책 검증은 구분해 기록합니다.

새 작업 폴더에서:

```sh
git clone https://github.com/nemory-dev/swallow.git
cd swallow
node --version        # v24.22.1 이상, 25 미만
npm --version
xcrun --find swiftc
npm ci
npm run dev
```

이미 저장소를 받았다면 해당 폴더에서 도구 확인과 `npm ci`부터 실행합니다. nvm이 이미 설치돼 있다면 `nvm install`·`nvm use`로 `.nvmrc`의 `24.22.1`을 선택할 수 있습니다.

`npm ci`는 패키지를 받고, Electron 44 바이너리는 첫 실행 때 별도로 다운로드될 수 있습니다. 미리 받으려면 `npx install-electron --no`를 실행하세요. `npm run dev`는 빌드 후 앱과 `127.0.0.1:5173` 개발 서버를 엽니다. renderer 변경은 자동 반영되며 `electron/`, `src/shared/`, `src/learning/` 변경은 앱 재시작이 필요합니다. 앱을 `⌘Q`로 종료하거나 개발 서버 터미널에서 `Ctrl+C`로 종료할 수 있습니다.

처음 앱을 체험할 때는 `npm start`로 개발 서버 없이 실행하고 [README의 첫 학습 절차](README.md#첫-학습-확인)를 확인하세요. `npm run preview`는 별도 브라우저 저장소의 미리보기이며 데스크톱 기록·AI 생성·PDF 가져오기를 제공하지 않습니다. `dev`·`preview`는 같은 기본 포트를 사용하므로 동시에 실행하지 않습니다. `npm run build`는 개발 출력만 생성하며 설치본을 만들지 않습니다. 실행·검증에 실제 AI 계정·토큰·로컬 모델을 제공할 필요는 없습니다.

공개 소스와 Mac `0.1.5-beta.1`·Windows `0.1.4-beta.1` 베타는 AI 없는 학습, Ollama 로컬 AI, 선택적 ChatGPT 공식 구독 연결을 제공합니다. 자체 OAuth 구현과 공식 로그인 버튼 자산을 포함하며, 수정된 과거 구독 SDK와 Gemini·Claude 연결은 포함하지 않습니다. 새 제공자를 도입할 때는 사용·재배포 조건과 데이터 흐름을 먼저 검토합니다. [ChatGPT 안내](docs/chatgpt-beta.md)와 [외부 고지](THIRD_PARTY_NOTICES.md)를 확인하세요.

## 이슈에서 Pull Request까지

문서 오탈자·번역·재현 가능한 버그 수정도 환영합니다. 먼저 기존 [이슈](https://github.com/nemory-dev/swallow/issues)와 [PR](https://github.com/nemory-dev/swallow/pulls)을 검색하세요. 큰 기능·의존성·데이터 구조 변경은 구현 전에 이슈에서 목적과 영향 범위를 논의해 주세요. 대화에서는 [행동 강령](CODE_OF_CONDUCT.md)을 따릅니다.

1. [버그 신고 또는 기능 제안 양식](https://github.com/nemory-dev/swallow/issues/new/choose)을 선택합니다. OS·CPU·앱 버전, 재현 순서, 기대/실제 결과를 적고 합성 예제를 사용하세요. 보안 취약점은 공개 이슈 대신 [비공개 신고](SECURITY.md)를 이용합니다.
2. GitHub에서 저장소를 **Fork**하고 자신의 fork를 clone합니다. 아래 `YOUR_GITHUB_USERNAME`을 본인 계정으로 바꾸세요. 이미 checkout이 있다면 `git status --short`를 확인하고 기존 작업을 보존합니다.

   ```sh
   git clone https://github.com/YOUR_GITHUB_USERNAME/swallow.git
   cd swallow
   git switch -c docs/short-description
   ```

3. 필요한 파일만 변경하고 아래 검증을 실행합니다. 브랜치 이름은 변경 목적에 맞게 선택하세요. 한국어·영어 문서의 지원 버전, 명령, 데이터 처리와 검증 한계는 함께 갱신합니다. 새 공개 문서는 [문서 목차](docs/index.md)·[영문 목차](docs/en/index.md)와 `scripts/prepare-public-source.mjs`의 명시적 목록에 추가합니다. 로컬 계획 폴더 전체를 공개 대상으로 추가하지 마세요.
4. `git diff`와 `git status --short`로 변경을 검토한 뒤, 제출할 파일만 직접 stage·commit하고 자신의 fork 브랜치에 push합니다. PR 대상은 `nemory-dev/swallow`의 `main`입니다. PR 양식에 목적·관련 이슈·검증 결과·미실행 항목·데이터 영향을 적습니다.
5. GitHub 검사 결과와 리뷰를 확인합니다. Windows CI의 `build`·`clean-smoke` 결과를 함께 확인하되, 실제 Windows 기기·계정 검증과 구분하세요. fork PR은 실행 승인 대기가 생길 수 있습니다. 문서만 수정해도 CI가 실행됩니다.

## 변경과 검증

1. 관련 코드·테스트와 저장소 지침을 읽고 `git status --short`로 기존 변경을 확인합니다. 다른 작업의 변경을 되돌리지 않고 작은 범위로 수정합니다.
2. 기능의 정상 동작과 빈 입력·잘못된 입력·저장 실패·취소·시간 초과·권한 부족을 관련 합성 fixture로 확인합니다. 사용자 DB나 인증 파일을 테스트에 사용하지 않습니다.
3. 현재 프로젝트에 존재하는 명령을 실행합니다.

   ```sh
   npm test
   npm run typecheck
   npm run build
   ```

   `npm run check`는 test와 build를 묶습니다. 별도 lint 스크립트는 없습니다.
4. UI 검증은 기존 `scripts/test-*-ui.mjs`의 요구 조건을 확인합니다. [README의 UI 전체 회귀 명령](README.md#검증과-공개-소스-준비)으로 공부·폴더·업데이트·Ollama·한영·번역·PDF 7종을 순차 실행합니다. Playwright·기기·권한 등이 없으면 실행하지 못한 이유를 기록하세요. 빌드 통과를 실제 모델·설치본·서명/공증·스토어 검증으로 표현하지 마세요.
5. 변경 설명에 목적, 변경 범위, 검증 명령과 결과, 미검증 항목, 사용자 데이터 영향을 적습니다. schema·공개 API·build 변경은 기존 데이터/호출자 영향을 설명합니다.

서버 설치·모델 다운로드·외부 AI 호출·계정 변경·배포를 자동 실행하는 테스트를 추가하지 마세요. 로컬 모델 실패 시 구독이나 유료 API로 자동 전환하지 않습니다. 외부 오류·로그에 원문·답안·토큰을 넣지 않습니다.

## UI 검증 준비

Playwright는 `package-lock.json`에 고정된 개발 의존성(`1.64.1`)이며 `npm ci`로 설치됩니다. 앱 기능은 이 도구에 의존하지 않지만 Electron UI 검증 스크립트가 사용합니다. 별도 설치나 lockfile 수정은 필요하지 않습니다.

저장소 루트에서 지원 Node 버전으로:

```sh
npm ci
npm run build
(for flow in study folders update ollama i18n translation pdf; do
  node "scripts/test-${flow}-ui.mjs" || exit 1
done)
node scripts/test-chatgpt-ui.mjs
```

다른 도구 폴더의 Playwright를 사용해야 할 때만 `SWALLOW_PLAYWRIGHT_MODULE`에 해당 `playwright/index.mjs`의 절대 경로를 지정합니다. 스크립트는 프로젝트의 Electron 바이너리, 임시 앱 저장소, 합성 AI·OAuth·업데이트 응답을 사용합니다. 실제 AI 계정은 필요하지 않습니다. 설치된 macOS 음성·GUI·localhost·PDF/OCR 권한에 영향을 받습니다. 실패한 시험을 제외해 통과 처리하지 말고 도구 버전·실행 명령·실패 또는 미검증 사유를 함께 기록하세요. 이 결과를 실제 모델 품질·계정·Keychain·서명된 설치본 검증으로 표현하지 않습니다.

## macOS 패키징 검증

패키징은 macOS 15 이상 / arm64 / Node 24에서 지원합니다. `npm run build`는 계속 개발 출력만 만들고, 아래 명령이 별도 패키지를 만듭니다. Electron Packager와 ASAR 도구는 버전을 고정한 개발 의존성이며 앱 안에는 포함하지 않습니다. DMG는 macOS 기본 `hdiutil`로 만듭니다.

```sh
npm run check
npm run make:mac:arm64
```

출력은 실행마다 `artifacts/macos/` 아래 새 폴더에 생성합니다. staging에는 renderer·Electron 빌드 결과, 잠긴 운영 의존성과 라이선스만 복사합니다. 원본 소스·테스트·내부 보고서·Git 이력·사용자 DB/PDF·개발 도구를 넣지 않습니다. Swift PDF helper는 ASAR 안에서 직접 실행할 수 없으므로 `Contents/Resources/native/swallow-pdf`에 두고, 패키지 실행 시 `process.resourcesPath`에서 찾습니다. 개발 실행은 기존 `dist-electron/native/swallow-pdf`를 사용합니다. 패키지에서는 `SWALLOW_DEV_URL`을 무시하고 내장 화면을 엽니다.

앱과 helper의 최소 대상은 macOS 15.0으로 맞춥니다. 이는 실제 macOS 15.0 기기 검증을 대신하지 않습니다. 최종 패키지는 인증서 없는 로컬 **ad-hoc 서명**으로 내부 코드와 리소스를 봉인합니다. 이는 기술적으로 서명이지만 Developer ID 서명·Apple 공증·개발자 신원 확인은 아닙니다. Keychain 인증서 자동 검색·프로비저닝 프로필·Apple 타임스탬프·공증을 사용하지 않고, 추가 entitlements도 부여하지 않습니다. 서명 또는 `codesign --verify --deep --strict`가 실패하면 DMG 생성을 중단합니다. 기존 명령이 만드는 `unsigned` 파일명은 Developer ID 미서명·미공증 후보를 뜻합니다.

패키징 명령 자체는 GitHub 업로드·릴리스·업데이트 feed 생성을 하지 않습니다. 리소스 무결성 검사와 Gatekeeper의 개발자 신뢰 정책은 별개이므로 ad-hoc 후보의 `spctl` 거절을 공증 통과로 표현하지 마세요. [README의 설치·보안 안내](README.md#dmg로-설치하기--릴리스-공개-후)와 실제 다운로드 사본의 앱별 허용·첫 실행·재실행을 별도로 확인하고, 실제 릴리스 공개는 최종 확인 뒤에 진행합니다.

### 다운로드 사본의 Gatekeeper 시험과 저장소 격리

`SWALLOW_DATA_DIR`는 앱을 시작한 프로세스에 전달해야 합니다. Finder에서 앱을 열거나 시스템 설정의 **그래도 열기**가 앱을 다시 실행하면, 앞서 터미널에서 전달한 환경변수가 유지된다고 가정하지 마세요. 실제 시험에서 시스템 설정의 재실행이 기본 저장소를 열었습니다. 시험 폴더에 앱을 복사한 것만으로 학습 데이터까지 격리되지는 않습니다.

실제 학습 기록이 있는 Mac에서는 앱을 모두 종료하고 데이터 폴더 전체를 먼저 백업하세요. 기본 저장소를 한 번도 열지 않아야 하는 시험은 별도 macOS 사용자나 VM에서 수행합니다. 앱별 허용 후 자동으로 열린 앱은 편집 없이 종료하고, 허용한 동일 시험본을 다음처럼 다시 실행할 수 있습니다. 아래 경로는 실제 절대 경로로 바꿉니다.

```sh
swallow_test_app="/absolute/copied/Swallow.app"
swallow_test_data="/absolute/test-user-data"
mkdir -p "$swallow_test_data"
/usr/bin/open -n -a "$swallow_test_app" --env "SWALLOW_DATA_DIR=$swallow_test_data"
```

새 프로세스의 `SWALLOW_DATA_DIR`와 열린 `library.sqlite` 경로가 모두 시험 저장소인지 확인한 뒤 합성 자료를 입력하세요. `open`의 종료 코드 0만으로 앱 실행·데이터 격리를 통과로 판정하지 않습니다. 보안 경고 확인과 앱별 허용은 별도 단계이며, 이 명령이 Gatekeeper 검사를 우회하지는 않습니다.

기존 UI 7종에 더해 **생성된 실제 앱**을 검증하려면 Playwright를 위 절차로 준비하고 출력된 경로를 지정하세요.

```sh
npm run test:packaged-ui -- /absolute/path/to/Swallow.app "$PWD/tests/fixtures/pdf"
```

이 시험은 임시 저장소·무관한 작업 폴더·빈 `PATH`에서 패키지 앱을 세 번 열어 첫 학습·답변/노트 저장·재실행·PDF 가져오기/렌더링·한영 OCR·PDF 메모 보존을 확인합니다. 실제 Ollama를 호출하지 않습니다. 테스트 실행 도구 자체에는 Node와 Playwright가 필요하지만, 실행되는 앱은 외부 Node/Swift 명령을 사용하지 않습니다.

소스 없는 실행을 재현하려면 **별도로 만든 임시 소스 사본**에서 패키징하고 앱과 PDF fixture를 사본 밖으로 복사한 뒤, 그 임시 소스 폴더를 다른 이름으로 옮깁니다. 원래 임시 소스 경로를 세 번째 인자로 주면 시험 전체에서 해당 경로가 없다는 것도 검사합니다. 사용 중인 저장소나 사용자 저장 폴더를 옮기거나 삭제하지 마세요.

```sh
npm run test:packaged-ui -- /absolute/copied/Swallow.app /absolute/copied/pdf-fixtures /absolute/old-temporary-source-path
hdiutil verify /absolute/path/to/Swallow-0.1.5-beta.1-macOS-arm64-unsigned.dmg
```

DMG의 실제 파일명은 출력 경로를 따릅니다. 성공 후에도 실제 macOS 15.0·다른 기기·서명/공증·다운로드 Gatekeeper·버전 교체·해당 후보의 공개 여부는 별도 검증 항목으로 기록하세요.

## 문의와 보안

기여·개인정보 문의는 nemory.dev@gmail.com으로 연락해 주세요. 취약점은 [보안 신고 절차](SECURITY.md)를 따라 같은 이메일에 비공개로 전달합니다. 공개 이슈·PR에 실제 인증 정보나 학습 자료를 첨부하지 마세요.

현재 지원 범위와 공개 소스 검사 명령은 [README](README.md), 외부 구성요소의 원문 고지는 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md), 데이터 처리는 [개인정보 안내](PRIVACY.md)를 확인하세요.
