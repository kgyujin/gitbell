; Windows 설치 파일(NSIS) 추가 동작.
; '설정 → 앱'에서 GitBell을 지우면, 앱이 만든 '로그인할 때 열기' 항목(Run 레지스트리 값)도 지운다.
; 업데이트(새 버전 설치 중 예전 버전 제거)일 때는 설정을 이어 쓰도록 남긴다.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "io.github.kgyujin.gitbell"
  ${endIf}
!macroend
