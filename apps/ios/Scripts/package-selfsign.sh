#!/bin/sh
set -eu

if [ "$#" -ne 2 ]; then
    echo "Usage: $0 <CampusCharge.xcarchive> <output-directory>" >&2
    exit 2
fi

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
source_app="$1/Products/Applications/CampusCharge.app"
output_dir="$2"
version=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$source_app/Info.plist")
build=$(/usr/libexec/PlistBuddy -c 'Print CFBundleVersion' "$source_app/Info.plist")
ipa="$output_dir/kexiaomiao-ios-v$version.ipa"
metadata="$output_dir/ios-release.json"

mkdir -p "$output_dir"
if [ -e "$ipa" ] || [ -e "$metadata" ]; then
    echo "The output already contains an IPA or release metadata for v$version." >&2
    exit 1
fi

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir "$scratch/Payload"
app="$scratch/Payload/CampusCharge.app"
widget="$app/PlugIns/ChargeActivityWidget.appex"
ditto "$source_app" "$app"
test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$widget/Info.plist")" = "$version"
test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleVersion' "$widget/Info.plist")" = "$build"

build_id=$(uuidgen)
built_at=$(date -u +'%Y-%m-%dT%H:%M:%SZ')
plutil -insert CampusSelfSignBuildID -string "$build_id" "$app/Info.plist"
plutil -insert CampusSelfSignBuiltAt -string "$built_at" "$app/Info.plist"
codesign --sign - --entitlements "$script_dir/../Widget/ChargeActivityWidget.entitlements" --generate-entitlement-der "$widget"
codesign --sign - --entitlements "$script_dir/../App/CampusCharge.entitlements" --generate-entitlement-der "$app"
codesign --verify --deep --strict "$app"
ditto -c -k --keepParent "$scratch/Payload" "$scratch/package.ipa"
unzip -tq "$scratch/package.ipa"

digest=$(shasum -a 256 "$scratch/package.ipa" | cut -d ' ' -f1)
cp "$scratch/package.ipa" "$ipa"
printf '{"buildID":"%s","digest":"sha256:%s"}\n' "$build_id" "$digest" > "$metadata"
printf '%s\n%s\n' "$ipa" "$metadata"
