# Data backup and local restore

Current business backup version is 24 (`202611270004_important_date_repeats`), wrapped by archive format v1 for image-inclusive exports. Training suggestion exclusions are included so removed teacher/course/exercise options stay removed after restore; versions 1–15 normalize this resource to an empty array. Insights retains deletion markers and hidden-version floors alongside semantic reading pointers and execution generations. Retained immutable snapshots and cross-report references are included; restoring a backup preserves deletion visibility and does not automatically recreate deleted reports. Manual memberships retain mode/expiry in `subscriptions` and purchase keys, paid/bonus durations and resulting expiry in `subscription_payments`; spending is not duplicated in a second purchase table. The manual membership regression test exports, restores and reopens these records with their reminder links.

EvaOrbit exports a self-contained ZIP from the authenticated production Supabase account. It contains business rows, referenced original uploads, and a SHA-256 manifest. The export endpoint is read-only and relies on the same account allowlist and row-level security as the rest of the app.

## Export

Open **Settings → Account & Backup** on the deployed Web version that contains this change and choose **Export backup**. The downloaded file is named `evaorbit-backup-YYYY-MM-DD.zip`. The page remembers the most recent successful export time in that browser only.

The archive contains `data.json`, `manifest.json`, and content-addressed `assets/<sha256>.<extension>` files. Identical bytes are stored once while each record keeps its own image binding. Archive format v1 wraps the existing business document v24; legacy versions 1–24 remain accepted. The illustration below shows an older business document shape:

```json
{
  "backup_version": 6,
  "exported_at": "2026-09-05T08:00:00.000Z",
  "schema": { "supabase_migration": "202609200001_memory_graph_v02" },
  "source": { "backend": "supabase" },
  "resources": {
    "memory_entities": [],
    "memory_facts": [],
    "memory_sources": [],
    "memory_fact_candidates": [],
    "food_logs": [],
    "food_places": [],
    "food_dishes": []
  }
}
```

`resources` contains every table in the explicit allowlist in `src/lib/data-backup.ts`. Rows retain their IDs, foreign-key values, timestamps, date-only anchors, and explicit-time flags. Supabase `user_id` values are removed because a local SQLite database has a fixed local owner.

Version 2 adds `memory_entities`, `memory_facts`, and `memory_sources`. Version 6 adds the reviewed `memory_fact_candidates` queue used by Memory Graph v0.2. Older accepted backups normalize resources that did not exist in that version to empty arrays, so restore never manufactures graph data.
Version 10 adds `software_library`, including platform lists, licence scope, acquisition method and optional acquisition dates. It is independent of subscription/payment tables. Versions 1–9 normalize its missing resource to an empty array; new-version backups require the resource. No software examples are created during migration or restore.
Version 11 adds `insight_reports` followed by `insight_report_versions`, preserving stable report IDs, immutable snapshots, evidence, request identities and version links. Versions 1–10 normalize missing report resources to empty arrays. Local restore deletes versions before reports and imports reports before versions; the version UPDATE guard remains enabled.
Version 12 adds `insight_runs` and `insight_run_attempts` after report versions, retaining bounded Agent attempts, frozen inputs, leases and result references. Versions 1–11 normalize these resources to empty arrays. Terminal attempts and their inputs remain immutable; restore inserts historical rows without updating them.

AI settings/providers/models, API-key ciphertext, push subscriptions, native device credentials, HealthKit aggregates/raw samples, authentication/session/cookie data, and import bookkeeping are excluded. Conversation text is retained, but provider/model foreign keys are set to `null` because the secret-bearing provider tables are excluded. The complete ZIP includes Tracker icons, cat avatars, Relations photos, Media covers, subscription/software icons, and user/assistant avatars. Only safe avatar appearance fields are read from AI settings; provider credentials remain excluded. Days background bytes already stored in business rows remain intact. Original uploads are preserved, without thumbnail compression. Unmanaged external Food image/attachment links and unsupported image paths cause the complete export to fail rather than pretending those files are backed up.

`GET /api/data-backup/export?format=archive` produces the complete ZIP with account-scoped Storage reads. The legacy endpoint without the format parameter still returns metadata-only JSON and explicitly marks uploaded images excluded. An old JSON cannot recover missing files by itself; if the source Storage still exists, create a new complete export before relying on it.

## Restore locally

Set the development backend explicitly in `.env.local`:

```dotenv
EVAORBIT_DATA_BACKEND=sqlite
EVAORBIT_SQLITE_PATH=./data/eva-orbit.db
```

Then run:

```sh
npm run data:restore -- path/to/evaorbit-backup-YYYY-MM-DD.zip
```

Run `npm run dev` once first if the local database has not been created yet, and stop that dev server before restoring. The command verifies the current SQLite schema, deletes only allowlisted local business tables, imports them in dependency order, and validates all foreign keys before committing. It refuses to run when `NODE_ENV=production`, on Vercel, or unless `EVAORBIT_DATA_BACKEND` is explicitly `sqlite`. It never reads `DATABASE_URL` or writes to Supabase.

## Image recovery and validation

Restore accepts the complete ZIP or a legacy JSON. ZIP extraction happens in a temporary sibling directory of the target SQLite file, checks paths, original image signatures, actual decompressed sizes, SHA-256, and complete bindings before touching business rows. Export and restore enforce the same limits: 128 MiB business JSON, 16 MiB manifest, 4 MiB per uploaded image, 1 GiB expanded files and 20,000 entries. Unknown/duplicate entries, missing images, a truncated archive, and mismatched record bindings are refused. The existing local-only restore restrictions remain. Stop the app before restoring. Ordinary database/file errors roll back the transaction and earlier image replacements; recovery copies are retained and their location reported if file rollback itself fails. An abruptly terminated restore must be checked and rerun from the intact ZIP before reopening the app. There is no cloud restore endpoint or automatic production restore.

The browser requires an image-inclusive ZIP response and a complete ZIP footer before recording export success. A failed/partial download or old metadata-only server response leaves the previous success timestamp unchanged. The endpoint streams archive entries, following [Vercel's guidance for large responses](https://vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions); it does not buffer all images into one response body. Very large exports are still subject to function duration and browser memory/storage constraints.

Native Tracker exports, internal safety snapshots and Parlor's private backup remain separate formats. Tracker export v2 now carries available original downloaded icons matched to record versions, and lists missing/stale icons explicitly; records and both queues remain intact. An offline queue export is still usable when an icon has not been downloaded. The next Host version waits for a completed system share before recording export success; cancel leaves the previous timestamp unchanged. Older Host exports are reported as having unverified icon coverage. The business restore CLI does not import the separate Tracker queue format. A downloaded cache is not a complete business backup, and cloud ZIP does not include unsynced local Tracker changes or local Parlor conversations. No credentials, system samples, or cache thumbnails are added to the business archive.

Checks: `src/lib/backup-archive.test.ts` verifies deduplication, inline-image preservation, truncated/corrupt/missing/path-traversal/binding rejection. `scripts/backup-images.test.mjs` exports actual isolated SQLite fixtures, removes source image storage, restores into a fresh database and verifies all seven actual module readers return identical bytes; database and mid-file failures preserve prior data. `scripts/backup-images-browser.mjs` decodes restored images through real loopback API routes, checks ZIP downloads and 402/1280 layouts, and refuses old-server/partial/error responses. This is not production, iPhone, or cloud-restore verification.

The last-successful-export keys for complete cloud ZIP and image-aware local Tracker exports are distinct from legacy metadata-only export keys, preventing an old JSON export from looking like a recent complete image backup. Swift export/share changes and XCTest require macOS and iPhone validation; no Native CI or device verification was run for this branch.
