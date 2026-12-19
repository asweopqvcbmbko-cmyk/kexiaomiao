#!/bin/sh
set -eu

if [ "${PLATFORM_NAME:-}" != iphonesimulator ] || [ "${CONFIGURATION:-}" != Debug ] || [ "${CODE_SIGNING_ALLOWED:-YES}" = NO ]; then
    exit 0
fi

entitlements="$SRCROOT/SimulatorDebug.entitlements"
app="$BUILT_PRODUCTS_DIR/CampusCharge.app"
extension=ChargeActivityWidget.appex

# Xcode puts iOS entitlements in the simulator binary and signs it on macOS
# separately. Add the debugger permission to that outer macOS signature.
for product in "$BUILT_PRODUCTS_DIR/$extension" "$app/PlugIns/$extension" "$app"; do
    if [ -d "$product" ]; then
        /usr/bin/codesign --force --sign - --entitlements "$entitlements" --timestamp=none --generate-entitlement-der "$product"
    fi
done
