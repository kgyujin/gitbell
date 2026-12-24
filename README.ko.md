<div align="center">

<img src="docs/icon.png" alt="GitBell 아이콘" width="96">

# GitBell

_GitHub 활동을 Mac 메뉴 막대나 Windows·Linux 트레이에서 바로 보고, 나를 기다리는 일은 맨 위에서 챙깁니다._

[![Release](https://img.shields.io/github/v/release/kgyujin/gitbell?logo=github)](https://github.com/kgyujin/gitbell/releases/latest)
[![macOS 13+](https://img.shields.io/badge/macOS-13%2B-black?logo=apple)](#macos)
[![Windows 10+](https://img.shields.io/badge/Windows-10%2B-0078D4?logo=windows)](#windows)
[![Linux](https://img.shields.io/badge/Linux-AppImage%20%C2%B7%20deb-FCC624?logo=linux&logoColor=black)](#linux)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[설치](#설치) · [기능](#기능) · [키보드](#키보드) · [GitHub을 확인하는 방법](#github을-확인하는-방법) · [자주 묻는 질문](#자주-묻는-질문) · [English](README.md)

<img src="docs/readme/hero-ko.png" alt="밝은 화면과 어두운 화면의 GitBell. 맨 위에 나를 기다리는 일, 마지막으로 본 뒤 새 소식, 오늘 활동이 보인다" width="820">

</div>

내가 접근할 수 있는 모든 저장소의 **PR, 리뷰, 댓글, 머지, 커밋**을 한곳에서 보고, 새 활동이 생기면 알림으로 받습니다. 봇이나 웹후크 같은 저장소 설정은 필요 없습니다.

## 움직이는 모습

<table>
<tr>
<td align="center" width="50%"><b>정리하기</b><br><img src="docs/readme/demo-triage-ko.gif" alt="맨 위의 나를 기다리는 일, 항목을 내일 아침까지 나중에 보기, 나중에 칸 펼치기, J로 옮겨 E로 읽음 표시" width="400"></td>
<td align="center" width="50%"><b>찾기와 집중</b><br><img src="docs/readme/demo-find-ko.gif" alt="type:review is:unread 검색, 보기로 저장, 칩으로 다시 열기, 알림·목록·일반 설정 탭" width="400"></td>
</tr>
</table>

## 설치

Node.js가 있다면 터미널에서 한 줄로 설치합니다. 내 OS에 맞는 설치 파일을 받아 설치하고 바로 실행합니다. 이 방법은 처음 열 때 서명 경고도 뜨지 않습니다.

```bash
npx gitbell
```

Node.js가 없다면 [Releases](https://github.com/kgyujin/gitbell/releases/latest)에서 내 OS에 맞는 설치 파일을 받아 실행합니다.

| OS | 받을 파일 |
| --- | --- |
| macOS 13 이상 (Apple 실리콘·Intel) | `.dmg` |
| Windows 10 이상 | `.exe` |
| Linux | `.AppImage` 또는 `.deb` |

> [!IMPORTANT]
> 설치 파일에는 코드 서명이 없어서, 브라우저로 받아 처음 열 때 OS가 경고합니다. 아래처럼 한 번만 허용하면 다음부터는 그대로 열립니다.

### macOS

`.dmg`를 열고 GitBell을 **응용 프로그램** 폴더로 끌어다 놓은 뒤 실행합니다. 메뉴 막대의 종 아이콘을 누르세요.

처음 열 때 "확인할 수 없다"는 경고가 뜨면 **시스템 설정 → 개인정보 보호 및 보안**에서 **그래도 열기**를 누르세요. 터미널에서는 다음 명령으로도 됩니다.

```bash
xattr -dr com.apple.quarantine /Applications/GitBell.app
```

### Windows

`.exe`를 실행하면 설치하고 바로 실행합니다. 작업 표시줄 시계 옆 트레이의 종 아이콘을 누르세요. 보이지 않으면 **^**(숨겨진 아이콘)을 열고 종 아이콘을 작업 표시줄로 끌어다 놓으세요.

"Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행**을 누르세요.

### Linux

```bash
chmod +x GitBell-*.AppImage && ./GitBell-*.AppImage   # AppImage
sudo apt install ./GitBell-*.deb                       # Debian·Ubuntu
```

GNOME에서는 트레이 아이콘을 보려면 [AppIndicator 확장](https://extensions.gnome.org/extension/615/appindicator-support/)이 필요합니다. 일부 데스크톱 환경은 트레이 아이콘을 왼쪽 클릭해도 반응하지 않습니다. 그때는 아이콘 메뉴의 **GitBell 열기**를 누르세요.

> [!NOTE]
> 0.5.x를 쓰고 있다면 `npx gitbell@latest`로 업데이트하세요. 예전 설치본을 정리하고 새 앱을 설치합니다. Windows는 설정과 기록이 그대로 이어집니다. macOS는 예전 앱(SwiftUI)과 저장 방식이 달라 처음 실행처럼 다시 채우고, 앱에 넣었던 토큰도 다시 넣어야 합니다(GitHub CLI를 쓰면 할 일이 없습니다).

### GitHub 연결

<img src="docs/readme/onboarding-ko.png" alt="GitHub 계정 연결 화면" width="360" align="right">

처음 열면 GitBell이 순서대로 안내합니다. 터미널은 쓰지 않아도 됩니다.

1. **GitHub 열기**를 누르세요. 필요한 권한을 미리 골라 둔 토큰(GitBell이 내 활동을 읽게 해 주는 열쇠) 만들기 페이지가 열립니다. 맨 아래의 **Generate token**을 누르세요.
2. 만든 토큰을 복사해 GitBell에 붙여넣으세요. 바로 연결됩니다.

[GitHub CLI](https://cli.github.com)에 이미 로그인해 두었다면 할 일이 없습니다. `gh` 로그인을 그대로 씁니다. GitBell을 쓰려고 새로 설치할 필요는 없습니다.

> [!TIP]
> 세분화 토큰(fine-grained)은 알림함을 읽지 못합니다. 이 토큰도 쓸 수 있지만, 그때는 최근 push가 있는 저장소만 확인합니다.

<br clear="right">

## 기능

### 나를 기다리는 일

내게 온 리뷰 요청, 나를 부른 @멘션, 내 PR에 달린 리뷰와 댓글은 목록 맨 위 **나를 기다리는 일**에 따로 모입니다. 리뷰 요청은 읽어도 리뷰를 마칠 때까지 남고, 나머지는 읽으면 빠집니다. 필요 없을 때는 접어 둘 수 있습니다. 이미 읽어 오는 자료만으로 가려내므로 API 요청이 늘지 않고, AI도 쓰지 않습니다.

목록 위의 **마지막으로 본 뒤 새 소식 N개**는 패널을 마지막으로 연 뒤 들어온 것을 종류별로 셉니다. 칩을 누르면 그것만 보이고, **여기까지 봤어요** 줄이 어디까지 봤는지 알려 줍니다.

### 내 리뷰

<img src="docs/readme/reviews-ko.png" alt="내 리뷰: 리뷰 요청이 맨 위에 있는 리뷰할 수 있는 PR, 그 아래 리뷰 뒤 새 커밋 표시가 붙은 내가 리뷰한 PR" width="360" align="right">

필터 줄의 **내 리뷰** 칩을 누르면 그 자리에서 목록이 내 리뷰로 바뀝니다. 리뷰할 것과 리뷰한 것을 한눈에 챙길 수 있고, 칩을 다시 누르거나 <kbd>Esc</kbd>를 누르면 알림 목록으로 돌아옵니다.

- **리뷰할 수 있는 PR.** 다른 사람이 연 열린 PR 중 아직 리뷰하지 않은 것입니다. 초안은 빼고, 내게 리뷰를 요청한 PR이 맨 위에 옵니다.
- **내가 리뷰한 PR.** 최근 30일 동안 리뷰한 PR과 내가 남긴 결과(승인, 수정 요청, 댓글)입니다. 리뷰한 뒤 새 커밋이 들어오면 **리뷰 뒤 새 커밋**이 붙어 다시 볼 PR을 알 수 있습니다. 머지되거나 닫힌 PR도 표시합니다.

저장소마다 처음 한 번만 GitHub에 질의 하나로 최근 PR의 리뷰를 읽어 와 처음부터 정확하게 채웁니다. 그 뒤로는 확인할 때 이미 읽어 오는 자료(저장소마다 최근 바뀐 PR 30개와 바뀐 PR의 리뷰)만 쓰므로 API 요청이 늘지 않고, AI도 쓰지 않습니다.

<br clear="right">

### 나중에 보기

<img src="docs/readme/snooze-ko.png" alt="다시 알려 줄 때 메뉴: 1시간 뒤, 오늘 저녁(오후 6시), 내일 아침(오전 9시), 새 활동이 생기면" width="360" align="right">

지금은 볼 수 없다면 항목에 마우스를 올려 알람 단추를 누르거나, <kbd>S</kbd>를 누르거나, 우클릭해 **나중에 보기…**를 고르세요. **1시간 뒤**, **오늘 저녁 (오후 6시)**, **내일 아침 (오전 9시)**, **새 활동이 생기면** 중에서 고릅니다. 항목은 맨 아래 **나중에** 칸으로 옮겨졌다가, 때가 되면 안 읽음으로 돌아오고 알림도 옵니다.

<br clear="right">

### 검색과 저장한 보기

<img src="docs/readme/search-ko.png" alt="is:unread -type:commit 검색과 필터 아래의 저장한 보기 칩 '리뷰할 것'" width="360" align="right">

제목, 사람, `#번호`로 찾거나, 아래 조건어를 섞어 좁힙니다.

| 조건어 | 찾는 것 |
| --- | --- |
| `repo:web` | 이름에 *web*이 들어간 저장소 |
| `author:mina` | mina가 한 활동 (`@mina`도 됩니다) |
| `type:review` | `pr`, `merge`, `review`, `request`, `comment`, `commit`, `push` |
| `is:unread` | `unread`, `read`, `mine`, `mention`, `bot` |
| `-is:bot` | 조건어 앞에 `-`를 붙이면 그것을 뺍니다 |

자주 쓰는 조건이 있다면 **보기 저장**을 누르고 이름을 붙이세요. 안 읽은 수가 붙은 칩이 생깁니다(8개까지). 칩을 한 번 더 누르면 전체로 돌아갑니다.

<br clear="right">

### 내 방식대로 받는 알림

<img src="docs/readme/settings-notifications-ko.png" alt="알림 설정: 알림 받을 범위(모든 활동, 나와 관련된 것만, 꺼짐), 알림 잠시 끄기, 알림 받을 시간, 하루 요약 알림, 소리 내기" width="360" align="right">

- **세 단계.** **모든 활동**, **나와 관련된 것만**(나를 기다리는 일과 내 PR의 모든 활동), **꺼짐** 중에서 고릅니다. 알릴 활동 종류도 고를 수 있습니다.
- **저장소별 설정.** 항목을 우클릭해 그 저장소만 따로 정합니다. 내 저장소는 모든 활동, 시끄러운 저장소는 꺼짐처럼요.
- **잠시 끄기.** 설정이나 트레이 아이콘 메뉴에서 1시간 동안, 오후 6시까지, 내일 오전 9시까지 끌 수 있습니다. 다시 켜면 그동안 놓친 것을 알림 하나로 요약해 줍니다.
- **알림 받을 시간.** 요일과 시간을 정하면, 그 밖에 생긴 활동은 모아 두었다가 시간이 시작될 때 요약 알림 하나로 보냅니다. 리뷰 요청만은 그래도 바로 받을 수 있습니다.
- **하루 요약 알림.** 하루 한 번, 정한 시각에 아직 안 읽은 것을 알림 하나로 알려 줍니다.

<br clear="right">

### 목록에서 더

<table>
<tr>
<td width="50%" valign="top">

**우클릭 메뉴.** 열기, 링크 복사, 읽음·안 읽음 표시, 그 저장소만 보기, 저장소 알림 범위 정하기, 저장소 숨기기.

</td>
<td width="50%" valign="top">

**촘촘한 목록.** 한 번에 많이 보고 싶을 때는 항목을 한 줄씩 보여 줍니다. 그림은 알림을 잠시 끈 상태로, 맨 위에서 바로 **다시 켜기**를 누를 수 있습니다.

</td>
</tr>
<tr>
<td><img src="docs/readme/menu-ko.png" alt="우클릭 메뉴: 브라우저에서 열기, 링크 복사, 읽음 표시, 나중에 보기…, web만 보기, web 알림 범위, web 숨기기" width="380"></td>
<td><img src="docs/readme/compact-ko.png" alt="한 줄씩 보이는 촘촘한 목록과 알림을 쉬는 중 띠" width="380"></td>
</tr>
</table>

- **필터.** 종류(PR, 리뷰, 커밋), 저장소, **안 읽음**으로 좁힙니다. 내 PR에 다른 사람이 한 활동만 보려면 `is:mine`으로 검색합니다. 최신순, 저장소별, 안 읽은 것 먼저로 정렬합니다.
- **소음 줄이기.** 내가 한 활동은 처음부터 숨기고, 봇 활동도 숨길 수 있습니다.
- **되돌리기.** 묶음을 통째로 읽음 표시했다면 <kbd>⌘</kbd> <kbd>Z</kbd> / <kbd>Ctrl</kbd> <kbd>Z</kbd>로 되돌립니다.
- **GitHub과 읽음 상태 맞추기.** GitHub에서 읽은 PR·이슈는 GitBell에서도 읽음이 됩니다. GitBell에서 PR이나 이슈의 활동을 모두 읽으면 GitHub 알림도 읽음으로 바뀝니다. GitHub은 알림을 다시 안 읽음으로 돌릴 수 없어서, 되돌릴 수 있도록 몇 초 기다렸다가 바꿉니다. push처럼 GitHub 알림이 없는 활동은 이 컴퓨터에서만 기억합니다.

### 세 탭으로 나눈 설정

<img src="docs/readme/settings-general-ko.png" alt="일반 설정: 계정, 확인 간격, 로그인 시 열기, 트레이 수, 어디서나 GitBell 여는 단축키" width="360" align="right">

**알림**, **목록**, **일반** 탭으로 나뉩니다. 일반 탭에서는 이런 것을 정합니다.

- **어디서나 GitBell 열기.** 어느 앱에서든 단축키로 패널을 열고 닫습니다. 기본은 <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>G</kbd>(Mac: <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>G</kbd>)이고, 바꾸거나 끌 수 있습니다.
- **트레이 수.** 모든 안 읽음을 셀지, 나를 기다리는 일만 셀지 고릅니다. 종에는 작은 고양이 귀가 있습니다. 수를 꺼도 안 읽은 것이 있으면 macOS는 종의 속이 채워지고, Windows와 Linux는 빨간 점이 붙습니다.

GitBell은 시스템의 밝은·어두운 화면과 언어(한국어·영어)를 따르고, 키보드와 화면 읽기 프로그램(VoiceOver, 내레이터)으로도 쓸 수 있습니다.

<br clear="right">

## 키보드

| 하고 싶은 것 | 누를 키 |
| --- | --- |
| 어느 앱에서든 GitBell 열고 닫기 | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>G</kbd> (Mac: <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>G</kbd>) |
| 다음 / 이전 항목 | <kbd>J</kbd> / <kbd>K</kbd> (화살표 키도 됩니다) |
| 항목 열기 | <kbd>Enter</kbd> |
| 읽음 표시 | <kbd>E</kbd> |
| 나중에 보기 | <kbd>S</kbd> |
| 검색 | <kbd>/</kbd> 또는 <kbd>⌘</kbd> <kbd>F</kbd> (Windows: <kbd>Ctrl</kbd> <kbd>F</kbd>) |
| 지금 확인 | <kbd>⌘</kbd> <kbd>R</kbd> (Windows: <kbd>Ctrl</kbd> <kbd>R</kbd>) |
| 설정 열기 | <kbd>⌘</kbd> <kbd>,</kbd> (Windows: <kbd>Ctrl</kbd> <kbd>,</kbd>) |
| 읽음 표시 되돌리기 | <kbd>⌘</kbd> <kbd>Z</kbd> (Windows: <kbd>Ctrl</kbd> <kbd>Z</kbd>) |
| 우클릭 메뉴 | <kbd>Shift</kbd> <kbd>F10</kbd> (Windows) |
| 검색·설정·내 리뷰·패널 닫기 | <kbd>Esc</kbd> |

## GitHub을 확인하는 방법

GitBell은 몇 분마다(1·2·5·10·15분, 기본 1분) 확인하면서 [API 한도](https://docs.github.com/ko/rest/using-the-rest-api/rate-limits-for-the-rest-api)를 아껴 씁니다.

- **바뀐 것만.** 새 push나 알림함 소식이 온 저장소는 바로 읽고, 조용한 저장소는 15분마다 한 번 읽습니다.
- **조건부 요청.** 바뀌지 않은 응답은 `304 Not Modified`로 받습니다. GitHub은 이 응답을 한도에 세지 않습니다.
- **묶어서 읽기.** 바뀐 PR들의 리뷰는 PR마다 따로 묻지 않고 GraphQL 한 번으로 읽습니다. GraphQL 한도는 REST 한도와 따로 셉니다.
- **오프라인이면 쉬기.** 인터넷 연결이 없으면 요청하지 않고, 다시 연결되면 바로 확인합니다.
- **한도가 얼마 안 남으면 줄이기.** 남은 요청이 적으면 미뤄도 되는 일은 하지 않고, 한도에 걸리면 풀릴 때까지 기다립니다.
- **놓치지 않기.** 어떤 저장소를 잠깐 읽지 못하면 다음 확인 때 실패한 시점부터 다시 읽습니다.

> [!NOTE]
> GitHub과만 통신합니다(새 버전 확인도 1시간에 한 번 GitHub Releases를 봅니다). 토큰은 운영체제의 암호화 기능(macOS 키체인, Windows DPAPI, Linux 비밀번호 저장소)으로 암호화해 이 컴퓨터에만 둡니다.

## 업데이트와 지우기

```bash
npx gitbell@latest                  # 터미널에서 업데이트
npx gitbell uninstall               # 앱만 지우고 설정은 남기기
npx gitbell uninstall --purge       # 설정, 기록, 저장한 토큰까지 지우기
```

새 버전이 나오면 패널의 띠로, 알림을 켜 두었다면 알림으로도 알려 줍니다. **업데이트**를 누르면 GitBell이 새 버전을 받아 GitHub Release의 파일과 같은지 확인하고, 설치한 뒤 다시 열립니다. 설정과 기록은 그대로 이어집니다. **나중에**를 누르면 하루 동안 띠를 숨기고, 그동안에도 설정 화면 맨 아래에서 업데이트할 수 있습니다.

`.deb`로 설치했거나 쓰기 권한이 없는 폴더에 둔 앱은 스스로 바꿀 수 없습니다. 이때는 단추가 **내려받기**로 바뀌고 내려받기 페이지를 엽니다.

Node.js 없이 지울 때는 각 OS의 방법을 따릅니다. 설정과 기록은 남으니, 모두 지우려면 아래 폴더도 지우세요.

| OS | 지우기 | 설정·기록·저장한 토큰 |
| --- | --- | --- |
| macOS | 응용 프로그램 폴더에서 GitBell을 휴지통으로 | `~/Library/Application Support/GitBell` |
| Windows | **설정 → 앱 → 설치된 앱 → GitBell → 제거** | `%APPDATA%\GitBell` |
| Linux | AppImage 파일 지우기 또는 `sudo apt remove gitbell` | `~/.config/GitBell` |

## 자주 묻는 질문

<details>
<summary><b>어떤 저장소가 안 보여요.</b></summary>

GitBell은 최근 3일 안에 push가 있었던 저장소와 GitHub 알림함에 새 소식이 온 저장소를 확인합니다. 조용하던 저장소도 새 활동이 생기면 바로 나타납니다. GitHub에서 그 저장소를 **Ignore**로 두지 않았는지, **설정 → 숨긴 저장소**에 들어 있지 않은지 확인하세요.

SAML SSO를 쓰는 조직이라면 토큰을 그 조직에 승인해야 합니다. `gh auth refresh`를 실행하거나, GitHub 토큰 목록에서 **Configure SSO**를 누르세요.
</details>

<details>
<summary><b>알림 배너가 안 떠요.</b></summary>

먼저 알림을 잠시 꺼 두었거나 **알림 받을 시간** 밖이 아닌지(그러면 목록 맨 위에 띠가 보입니다), 그 저장소를 **꺼짐**으로 두지 않았는지(항목을 우클릭) 확인하세요. 그다음 GitBell의 **설정 → 알림**에서 **테스트 알림**을 눌러 보세요. 아무것도 뜨지 않으면 **시스템 설정 → 알림 → GitBell**에서 알림을 허용하고 스타일을 **배너**나 **알림**으로 바꾸세요. 집중 모드가 켜져 있을 때도 배너가 가려집니다.

Windows에서는 **설정 → 알림 → 시스템 설정 열기**에서 GitBell 알림이 켜져 있는지 확인하세요. 방해 금지(집중 지원)가 켜져 있으면 배너가 뜨지 않습니다.
</details>

<details>
<summary><b>어떤 활동이 몇 분 늦게 보여요.</b></summary>

push와 GitHub 알림함에 오는 소식은 다음 확인 때 바로 보입니다. 지켜보지(Watch) 않는 저장소의 활동(예: 조직 저장소의 댓글)은 최대 15분 늦을 수 있습니다. API 한도를 아끼려고 조용한 저장소는 덜 자주 확인하기 때문입니다. 지금 확인하려면 <kbd>⌘</kbd> <kbd>R</kbd> / <kbd>Ctrl</kbd> <kbd>R</kbd>을 누르세요.
</details>

<details>
<summary><b>소스에서 직접 빌드할 수 있나요?</b></summary>

모든 OS가 같은 Electron 앱을 씁니다. Node.js 22 이상이 필요합니다.

```bash
git clone https://github.com/kgyujin/gitbell && cd gitbell
npm install
npm start           # 실행
npm run demo        # 가상 자료로 패널 열기
npm test            # 단위 테스트
npm run test:e2e    # 앱을 띄워 확인하는 테스트
npm run dist        # 이 OS의 설치 파일을 dist/에 만들기
```
</details>
