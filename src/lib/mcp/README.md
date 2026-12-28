# MCP boundary

The remote MCP endpoint checks credentials and connection permissions before
opening the user's Repository over the guarded Data API channel. The eight
generic tool contracts share the resource registry. Discovery and execution
apply the current connection policy. The registry semantics below describe
business capabilities, including operations reserved for the user interface.
See [Agent access and cutover](../../../docs/AGENT_ACCESS.md).

Each registered resource declares capabilities and a public schema, validates
create/update payloads strictly, documents its update mode, and delegates
deletes and non-CRUD actions to existing business services. Register resources
one at a time rather than mirroring every database table.

The registry explicitly registers business resources and actions. Food Log, Drink Log, Food Library,
daily nutrition and manual energy now route through generic tools to their
existing parsers/services. Drink mutations include item.limits. Food portions
preserve snapshots; Food Library create is name/brand upsert and removal keeps
referenced history. Daily Energy replacement is an explicit upsert action.
Tracker search supports cursors so generic discovery can read more than 100
Trackers; use get for fields and create_entry with data.values.

`insight_context` exposes only get, accepting `yesterday` or `day/YYYY-MM-DD`
for an ended Asia/Shanghai natural day. It delegates to the same read-only
context service used internally, with 7/30-day baselines and explicit caps,
omissions and provenance. It never persists reports or catches up subscriptions.
See [Insights context](../../../docs/INSIGHTS_CONTEXT.md).

The report feature is retired: production does not register `insight_run` or
`insight_report`, and exposes no report UI/API. `insight_context` remains read only;
its compatible `related_reports` field is empty and no longer queries reports.

Schema discovery includes `create_fields`, `update_fields`, Cat Record
`field_variants`, `required_conditions`, `usage_guidance`, `search_schema`,
`operation_semantics`, and `action_schemas`. Keyword fields and filter keys are
separate; `searchable_fields` remains for compatibility. Generic discovery identifies
EvaOrbit as long-term personal context: retrieve Memo, Graph and relevant business
records before guessing existing facts or asking the user to repeat saved context.
Memo supplies narrative context; resolve Entity names/aliases before querying Facts.
Use active status and the relevant validity date for current Graph assertions;
combine narrative, relationships and domain records when needed. Search before
creating duplicates. Retrieval does not authorize writing: durable memory requires
an explicit user request; do not retain casual remarks or assistant guesses.

Apple Calendar currently synchronizes **one-way into EvaOrbit**. Generic MCP
Calendar writes affect local EvaOrbit records, not Apple Calendar.

Action contracts are the allowed-key
boundary as well as documentation; unsupported data is rejected before any
service is invoked. Tracker child mutations must belong to the specified
Tracker. Cat Pet delete remains a compatibility archive entry point and reports
`deleted: false, action: "archived"`. Cat Routine archive retains the routine and
execution history and stops reminders. Cat Routine delete removes the routine
and owned reminder (with occurrences), reports `deleted: true`, and preserves
generated care records and notification delivery snapshots.

`task` exposes the restored Task module through generic MCP CRUD. Search accepts
status and priority filters, optional `due_time` values project into unified
Reminder delivery, and completion and reopening remain explicit actions.

Memory Graph v0.1 registers three resources without changing the generic MCP
tool protocol:

- `memory_entity`: canonical-name and alias search, get/create/update, archive,
  restore, and atomic merge. Merged entities remain readable redirects.
- `memory_fact`: direct `in`/`out`/`both` entity queries with predicate,
  perspective, status, and `valid_on` filters; get and metadata-only
  update; invalidate and restore. Subject, predicate, object, and perspective
  cannot be rewritten by update.
- `memory_source`: forward lookup by Fact and reverse lookup by resource plus an
  opaque string record ID, with create/get/update/delete for provenance links.
  Keyword search checks excerpt, note and source_resource before pagination.

Memo, Entity, Fact, Source and Candidate support next_cursor and has_more.
Continue with the same filters and query. Use filters.order=created for traversal.
The default display order preserves each resource's existing sort keys.

`perspective_entity_id` attributes an assertion's viewpoint; it is not access
control or a claim about what an Identity knows. `valid_to` ends real-world
validity, while `invalidated` records graph correction or withdrawal. Entity
and Fact delete are intentionally unavailable.

Known implementation limits remain visible in schema metadata, not fixed by this
documentation change: Relation Event update requires complete input; bounded
post-filtered keyword searches can miss records; owner Web Food Dish removal may archive referenced rows. External Food Dish delete requires the explicit own-menu grant, only removes a verified creator's unreferenced new item, and refuses archived/referenced/unknown creators; formal Graph writes use the Candidate transaction; direct Fact create is rejected. Reminder delete
dispatches by owner (Cat Routine skips one occurrence). Subscription reads can
catch up automatic payments and advance renewal dates. These need separate
business/contract decisions rather than documentation pretending different behavior.

Subscription `mode=manual` is an explicit exception to recurring read catch-up:
it uses `expires_on`, never auto-books or advances a billing cycle, and does not
predict a future payment. `record_purchase` writes one actual payment carrying
the purchase/bonus duration and resulting `valid_until`; callers must retain a
stable `purchase_key` for retries. Expiry-only PATCH and expiry reminder
complete/skip never create payments. Queries return mode and derived
`membership_state`; expired is not a new persisted lifecycle status.

## Governed memory writes

memory_candidate search/get and action submit use the existing Candidate service.
Ordinary promote/reject is restricted to the trusted Web review entry; it is not exposed through MCP.
Every MCP submission requires a stable request_id, including manual inference. Direct memory_fact create is disabled. user_confirmed submissions require
direct_statement, a chat Source containing the user's original excerpt, written_by
and a UUID request_id. This is a caller declaration, not independently verified consent.
The response contains candidate audit and promoted_fact_id. Candidate search supports
promoted_fact_id to trace a formal Fact back to its writer and review client.
Source PATCH includes source_record_id; note-only evidence and last-valid-source
deletion for an active Fact are refused. See docs/MEMORY_WRITE_GOVERNANCE.md.

## Days / 如期

`important_date` supports paginated search/get/create/PATCH, owner-only removal and explicit pin/unpin/archive/restore actions. `important_date_category` is a read-only paginated category/color/count catalog; shared color changes go through a date. Gregorian and lunar input, short-month/leap rules and reminders reuse the same validators and business save transaction as the UI. Search defaults to active dates; from/to filter the next real Gregorian occurrence at as_of, not the stored original date. Derived counts disclose calculated_for. Cursor pages freeze that reference day; restart after data changes.

Apply `202611270001_important_dates_lunar.sql` and then `202611270002_important_dates_mcp.sql` before publishing this MCP version. The latter replaces the unconditional external-OAuth denial with the existing verified bridge boundary, retaining owner isolation for both date and category tables. Existing connections gain no new grants; authorize Days capabilities under AI Access. Permanent removal follows the existing owner-only boundary. See [Days rules and examples](../../../docs/DAYS.md).
