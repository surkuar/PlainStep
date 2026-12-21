#!/usr/bin/env bash
# Downloads release APKs of the real open-source Android apps under mobile/real-apps
# and checks each against a pinned SHA-256, so a changed release asset fails here
# instead of being installed. To upgrade, change the tag, asset and checksum together.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)/apps"
mkdir -p "$DIR"

verify() { # file expected-sha256
  local actual
  if command -v sha256sum >/dev/null; then actual="$(sha256sum "$1" | cut -d' ' -f1)"
  else actual="$(shasum -a 256 "$1" | cut -d' ' -f1)"; fi
  if [[ "$actual" != "$2" ]]; then
    echo "Checksum mismatch for $1: expected $2, got $actual" >&2
    rm -f "$1"
    exit 1
  fi
}

# Fossify Calculator: github.com/FossifyOrg/Calculator (package org.fossify.math)
FOSSIFY_CALCULATOR_TAG="1.4.0"
FOSSIFY_CALCULATOR_ASSET="calculator-10-foss-release.apk"
FOSSIFY_CALCULATOR_SHA256="7c5443c22d6d62c67dfe80df33ea9161ff0fa440f92590bcb45d7008b57613ed"
curl -fsSL -o "$DIR/fossify-calculator.apk" \
  "https://github.com/FossifyOrg/Calculator/releases/download/${FOSSIFY_CALCULATOR_TAG}/${FOSSIFY_CALCULATOR_ASSET}"
verify "$DIR/fossify-calculator.apk" "$FOSSIFY_CALCULATOR_SHA256"
echo "Fossify Calculator ${FOSSIFY_CALCULATOR_TAG}: $DIR/fossify-calculator.apk (SHA-256 ok)"
