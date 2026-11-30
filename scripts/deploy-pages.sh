#!/usr/bin/env bash
# web/ 폴더의 커밋된 내용을 gh-pages 브랜치로 올려 GitHub Pages에 배포한다.
# 사용법: 커밋한 뒤 ./scripts/deploy-pages.sh
# 배포 주소: https://sws0230.github.io/HAS/
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if ! git diff --quiet HEAD -- web || [ -n "$(git ls-files --others --exclude-standard web)" ]; then
  echo "web/에 커밋하지 않은 변경이 있어요. 먼저 커밋해 주세요." >&2
  exit 1
fi

tree=$(git rev-parse HEAD:web)
src=$(git rev-parse --short HEAD)
git fetch -q origin gh-pages 2>/dev/null || true
if parent=$(git rev-parse -q --verify origin/gh-pages); then
  if [ "$(git rev-parse "$parent^{tree}")" = "$tree" ]; then
    echo "이미 같은 내용이 배포되어 있어요 ($src)."
    exit 0
  fi
  commit=$(git commit-tree "$tree" -p "$parent" -m "Deploy web/ from $src")
else
  commit=$(git commit-tree "$tree" -m "Deploy web/ from $src")
fi
git push -q origin "$commit:refs/heads/gh-pages"
echo "gh-pages 갱신 완료 ($src → ${commit:0:7}). 1~2분 뒤 https://sws0230.github.io/HAS/ 에 반영돼요."
