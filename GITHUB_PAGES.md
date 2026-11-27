# GitHub Pages 배포 방법

이 프로젝트에는 `.github/workflows/deploy.yml`이 들어 있어. `main` 브랜치에 코드를 올리면 GitHub Actions가 `npm ci`와 `npm run build`를 실행하고 `dist/`를 Pages에 배포해.

## 1. ZIP 풀기

`TEMA-Schematic-Studio.zip`을 내려받아 원하는 폴더에 압축을 풀어. `package.json`, `src/`, `public/`, `.github/`가 보이는 프로젝트 폴더를 사용하면 돼.

## 2. 빈 GitHub 저장소 만들기

GitHub에서 **New repository**를 눌러 새 저장소를 만들어. 예를 들어 `tema-schematic-studio`라고 이름 붙이면 사이트 주소는 `https://깃허브이름.github.io/tema-schematic-studio/` 형태야. 무료 GitHub 계정으로 Pages를 쓸 때는 공개 저장소를 선택해. 저장소를 만들 때 README나 다른 파일은 추가하지 않는 게 처음 올릴 때 편해.

## 3. VS Code에서 파일 올리기

압축 푼 프로젝트 폴더를 VS Code로 열고, **Terminal → New Terminal**에서 실행해. 아래 `USERNAME`과 `REPOSITORY`는 네 GitHub 사용자 이름과 저장소 이름으로 바꿔.

```sh
git init -b main
git add .
git commit -m "Initial TEMA Schematic Studio"
git remote add origin https://github.com/USERNAME/REPOSITORY.git
git push -u origin main
```

GitHub 로그인 창이 뜨면 본인 계정으로 로그인해. `git` 명령을 찾을 수 없다고 나오면 Git for Windows를 설치한 뒤 VS Code를 다시 열어.

## 4. Pages 배포 켜기

저장소의 **Settings → Pages → Build and deployment → Source**에서 **GitHub Actions**를 선택해. 이 저장소에는 이미 배포 workflow가 있으므로 다른 템플릿을 추가로 만들 필요 없어.

그 다음 **Actions** 탭에서 `Deploy static app to GitHub Pages` 실행 상태를 확인해. 처음 배포가 끝나면 Actions 실행 화면이나 Settings → Pages에 게시된 주소가 표시돼. 보통 몇 분 걸릴 수 있어.

## 5. 수정한 뒤 사이트 갱신하기

코드를 수정한 뒤 같은 VS Code 터미널에서 다음처럼 올리면 자동으로 다시 빌드하고 배포해.

```sh
git add .
git commit -m "Update schematic editor"
git push
```

## 문제가 생기면

- Actions에서 배포가 시작되지 않으면 커밋이 `main` 브랜치에 올라갔는지 확인해.
- `Permission denied` 또는 Pages 배포 오류가 나면 Settings → Pages의 Source가 **GitHub Actions**인지, 저장소 Actions 권한이 꺼져 있지 않은지 확인해.
- 빌드 오류가 나면 Actions에서 실패한 작업을 열고 `npm ci` 또는 `npm run build` 단계의 로그를 확인해.
- 첫 페이지는 열리는데 파일을 못 찾으면 배포 URL의 끝에 저장소 경로(`/REPOSITORY/`)가 포함됐는지 확인해.

GitHub 공식 안내도 사용자 정의 workflow를 쓸 때 Pages의 Source를 **GitHub Actions**로 지정하도록 설명해. https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
