#!/usr/bin/env bash
# Build and enter the omni dev container using Apple's native `container` CLI
# (https://github.com/apple/container) instead of Docker.
#
# Usage:
#   .devcontainer/run.sh            # build (if needed) and open a shell
#   .devcontainer/run.sh go build ./...
#   .devcontainer/run.sh bash -c 'cd frontend && npm test'
#
# One-time setup this script does NOT do for you: `container system start`
# (needs the container framework's launchd service running — run it yourself
# once, outside any sandboxed/non-interactive shell, and grant Full Disk
# Access to your terminal app if `container system start` fails with a
# permission error writing apiserver.plist).
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
REPO_ROOT="$(cd .. && pwd)"
IMAGE=omni-dev

if ! container image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "Building $IMAGE..."
  container build -t "$IMAGE" -f Dockerfile .
fi

# Named volumes persist the Go module/build cache and frontend node_modules
# across runs; --rm below only removes the container, not these volumes.
for vol in omni-go-pkg-mod omni-go-build-cache omni-frontend-node-modules; do
  container volume inspect "$vol" >/dev/null 2>&1 || container volume create "$vol"
done

exec container run -it --rm \
  -v "${REPO_ROOT}:/workspace" \
  -v omni-go-pkg-mod:/go/pkg/mod \
  -v omni-go-build-cache:/root/.cache/go-build \
  -v omni-frontend-node-modules:/workspace/frontend/node_modules \
  -w /workspace \
  "$IMAGE" \
  "${@:-bash}"
