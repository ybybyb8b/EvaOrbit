#!/usr/bin/env bash
set -euo pipefail

ipa_path="${1:?usage: xtool-install.sh <path-to-EvaOrbitHost-ad-hoc.ipa>}"
if [[ ! -f "$ipa_path" ]]; then
  echo "IPA not found: $ipa_path" >&2
  exit 1
fi

script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=xtool-env.sh
if [[ "$(sha256sum "$HOME/.local/bin/xtool" 2>/dev/null | awk '{ print $1 }')" != "786eadaa0d69ebbc2929674d718cc5daadc51c858833f3bedbd1c525b2ec617d" ]]; then
  echo "The audited xtool renewal binary is not active; no online install was attempted." >&2
  exit 1
fi
source "$script_directory/xtool-env.sh" --no-next-steps

# Identity is provisioned once from the verified installed app, on this
# computer only; never put it in Git or infer it from a different team.
identity_file="${XDG_CONFIG_HOME:-$HOME/.config}/evaorbit/expected-host-bundle-id"
if [[ ! -r "$identity_file" ]]; then
  echo "Existing EvaOrbit installation identity has not been verified locally; refusing to sign." >&2
  exit 1
fi
IFS= read -r XTL_EVAORBIT_EXPECTED_BUNDLE_ID < "$identity_file"
if [[ ! "$XTL_EVAORBIT_EXPECTED_BUNDLE_ID" =~ ^XTL-[A-Z0-9]+\.com\.evaorbit\.nativehost\.trackerspoc$ ]]; then
  echo "Expected EvaOrbit installation identity is invalid; refusing to sign." >&2
  exit 1
fi
export XTL_EVAORBIT_EXPECTED_BUNDLE_ID
repository_directory="$(cd -- "$script_directory/../.." && pwd)"
expiry_receipt="$repository_directory/tmp/ios-host-installation.json"
if [[ "${EVAORBIT_FORCE_RENEWAL:-0}" == "1" ]]; then
  if ! command -v python3 >/dev/null || [[ ! -r "$expiry_receipt" ]]; then
    echo "A previously verified installed profile expiration is required for explicit renewal." >&2
    exit 1
  fi
  XTL_EVAORBIT_RENEW_AFTER_UNIX="$(python3 - "$expiry_receipt" <<'PY_EO'
import json, sys, datetime
receipt = json.load(open(sys.argv[1]))
expires = datetime.datetime.fromisoformat(receipt["verifiedExpiresAt"].replace("Z", "+00:00"))
assert expires.tzinfo is not None
print(int(expires.timestamp()))
PY_EO
)"
  export XTL_EVAORBIT_RENEW_AFTER_UNIX
fi

echo "Using Windows usbmuxd through $USBMUXD_SOCKET_ADDRESS"
umask 077
install_log="$(mktemp)"
trap 'rm -f -- "$install_log"' EXIT
# pipefail keeps an installer failure from updating the reminder. Output is
# private and transient; only the non-sensitive verified expiry is persisted.
xtool install "$ipa_path" 2>&1 | tee "$install_log"

if [[ "${EVAORBIT_SKIP_RENEWAL:-0}" == "1" ]]; then
  echo "Host installed; production renewal reminders were left unchanged."
  exit 0
fi

# Only a successful install with exactly one genuine receipt can update the
# reminder. An old binary or incomplete receipt must not claim seven more days.
mapfile -t expiry_receipts < <(sed -n 's/^XTL_INSTALLED_PROFILE_EXPIRES_UNIX=\([0-9][0-9]*\)$/\1/p' "$install_log")
if [[ "${#expiry_receipts[@]}" != "1" ]]; then
  echo "Host installed; actual profile expiration unavailable. Renewal reminder left unchanged." >&2
  exit 0
fi
installed_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
expires_at="$(date -u -d "@${expiry_receipts[0]}" +%Y-%m-%dT%H:%M:%SZ)"
reminder_script="$script_directory/host-renewal-reminder.mjs"
if command -v node.exe >/dev/null 2>&1; then
  (cd "$repository_directory" && node.exe "$(wslpath -w "$reminder_script")" "$installed_at" "$expires_at") || true
elif command -v node >/dev/null 2>&1; then
  (cd "$repository_directory" && node "$reminder_script" "$installed_at" "$expires_at") || true
else
  echo "Host installed, but Node.js 24+ is required to record the installation and update the renewal reminder." >&2
fi
