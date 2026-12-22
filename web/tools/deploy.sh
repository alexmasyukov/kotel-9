#!/bin/bash
# Собрать сайт и выложить его в ветку gh-pages (GitHub Pages). Рабочее дерево и текущая ветка не меняются: npm run deploy
set -euo pipefail
cd "$(dirname "$0")/.."; npx vite build; touch dist/.nojekyll
export GIT_INDEX_FILE; GIT_INDEX_FILE="$(mktemp -d)/index"
GIT="git --git-dir=$(git rev-parse --absolute-git-dir) --work-tree=$PWD/dist"
(cd dist && $GIT add -A .)
commit=$($GIT commit-tree "$($GIT write-tree)" -m "Deploy $(git rev-parse --short HEAD)")
git push --force origin "$commit:refs/heads/gh-pages"
