# EvaOrbit iOS signing fallback (2026-12-22)

## Validated facts

- Release 5.2 (build 154.1, workflow 51072578506) is valid; CI passed native tests and both HealthKit entitlement checks.
- WSL uses a custom xtool, not the upstream binary. Original real-device-tested SHA-256 was 9f23739f9ca45a7506d3290878853e067706b26f510deefafc9728add3c5a628.
- Candidate custom xtool 1.26.0 (upstream 6aa880a5d767e75980f0cb7e12d02625f45809f5, branch xtool/1.26.0-evaorbit-20261222, run 51085388715) preserves the HealthKit background-delivery mapping; SHA-256 28b92e6bf0bac73035290e4a34f7f2ee84d310384a37f9bde1917941821be618. Build and CLI checks passed; normal online installation was not verified.
- Both ready-to-use local binaries are preserved. The local xtool-env.sh strictly allows only those exact hashes. Do not bypass the check. The original script and old binary are backed up.
- Anisette returned the required headers and Apple device-list read succeeded on ani.sidestore.io, yet device registration later failed before Apple returned a response (missing X-Apple-I-MD-M). Do not describe this as an account ban or as an IPA build problem. Do not keep retrying credentials/2FA, revoking certificates, or switching identities.
- The app uses the personal Team's XTL-prefixed application identity. Signing with another Team or stripping capabilities can create a distinct application or break HealthKit; never uninstall the original just to make a signing tool work.

## Offline updates while the existing profile remains valid

On 2026-12-22 a valid existing iPhone EvaOrbit profile matched the original local developer certificate and both HealthKit entitlements. Its latest observed expiration was 2026-12-25 13:17 Beijing. A signed 5.2 IPA was verified with local rcodesign in an isolated no-network namespace. A USB installer check verified matching installed bundle ID. This does not renew provisioning; future installations must re-check actual expiry and identity.

The user's WSL machine has:
- ~/.local/bin/evaorbit-offline-sign: reusable wrapper for a trusted IPA, expected SHA-256, and output path. It obtains profiles over local USB, refuses expired/mismatched profiles/certificates/permissions, and signs in an isolated network namespace. It does not install or extend expiry.
- ~/.local/share/eo-offline-tools/evaorbit-offline-sign.py: verifier/signer. Prepared for future releases, syntax/help checked; the original 5.2-specific implementation completed real signing and package verification.
- ~/.local/bin/evaorbit-offline-install: 5.2-specific SHA-pinned upgrade helper. Check-only passed; user performs installation. Never use the regular xtool install command for an already-signed IPA because it reprovisions. Do not reset renewal reminders based on an offline update.
- Private signing materials must never be sent to a remote build, logs, issue, chat, or cloud. Keep them on the user's PC; no raw private key output.

## Renewal follow-up

Monitor upstream xtool issues #525 and #539 and recent release fixes before existing profile expiration. Prefer a verified Windows/WSL-only solution; do not recommend purchasing a Mac, paid developer membership, or an untrusted signing service as the default. Native Windows CoreADI libraries are installed, but no supported production-ready provider has yet been verified for current xtool. Sideloadly's local Anisette exists, but switching the app signing tool is not acceptable without proof of unchanged Team, bundle ID, HealthKit and background-delivery entitlements. Evaluate authentication-only integration and bounded pre-request diagnostics without using the user's live Apple credentials. Any real account test or new signing procedure must respect user consent and existing release-confirmation practice.
