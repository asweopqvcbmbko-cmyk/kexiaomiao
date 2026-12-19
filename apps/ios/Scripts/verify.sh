#!/usr/bin/env bash
# Full verification on a macOS host without Xcode (CLT only).
set -euo pipefail
CLT=/Library/Developer/CommandLineTools
cd "$(dirname "$0")/../CampusKit"

echo "== swift build =="
swift build

echo "== swift test (Swift Testing) =="
DYLD_LIBRARY_PATH="$CLT/Library/Developer/usr/lib" \
DYLD_FRAMEWORK_PATH="$CLT/Library/Developer/Frameworks" \
swift test \
  -Xswiftc -F -Xswiftc "$CLT/Library/Developer/Frameworks" \
  -Xswiftc -I -Xswiftc "$CLT/Library/Developer/Frameworks" \
  -Xswiftc -plugin-path -Xswiftc "$CLT/usr/lib/swift/host/plugins/testing"

echo "== CampusGallery (macOS SwiftUI ImageRenderer) =="
swift run CampusGallery --out ../docs/screenshots

echo "== CampusLiveCheck (production /api/v1 end-to-end) =="
swift run CampusLiveCheck

echo "ALL VERIFICATION STEPS PASSED"
