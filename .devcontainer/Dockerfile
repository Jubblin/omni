# Interactive dev/build environment for omni: go build/test + npm build/test/lint.
#
# NOT the release Dockerfile — see /Dockerfile at repo root, a kres-generated
# multi-stage Buildkit pipeline for reproducible release artifacts and full codegen.
# Generated proto code (client/api/*.pb.go, frontend/src/api/**/*.pb.ts) is already
# committed to the repo, so this image skips protoc and the codegen toolchain
# entirely — it only needs to compile/test/lint what's already checked in.
#
# Versions matched to the repo's own Makefile (GO_VERSION, GOLANGCILINT_VERSION)
# and frontend/package.json's "engines.node" — re-sync if those drift.
FROM golang:1.26.7-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
      | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" \
      > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# golangci-lint, pinned to the same version `make lint-golangci-lint` uses.
RUN go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.12.2

WORKDIR /workspace
