#!/bin/sh
# Usage: sh scripts/set-author.sh "Name" "email" [base]
# Rewrites author and committer on the commits after base (default origin/master).
set -eu
[ $# -ge 2 ] || { sed -n '2,3p' "$0"; exit 1; }
export GIT_AUTHOR_NAME="$1" GIT_AUTHOR_EMAIL="$2" GIT_COMMITTER_NAME="$1" GIT_COMMITTER_EMAIL="$2"
git rebase "${3:-origin/master}" --exec 'git commit --amend --no-edit --reset-author'
git log --format='%h %an <%ae> | %s' "${3:-origin/master}..HEAD"
