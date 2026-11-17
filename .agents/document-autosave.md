# Task Answer autosave

`Form autosave` delegates persistence to `useFormAutosave` and the framework-independent `DocumentSync` in `@vocollege/app`. Form owns fields and validation, not debounce timers, an autosave mutation queue, or mutation acknowledgements. Forms without `autosave` keep the ordinary submit workflow.

## Task Answer integration

```tsx
<Form
  autosave
  autosaveKey={`task-answer:${process.id}:${task.id}`}
  autosaveInterval={1000}
  operations={{ category: 'validigTaskAnswer', get, create, update }}
  // Other ordinary Form props...
/>
```

Use a stable key for the *document*, including its parent for records that have not been created yet. Do not include the changing text or the newly allocated database ID in this key. Otherwise the controller remounts and cannot find the same draft. Existing records default to a key based on category, route ID and location. A change of document identity remounts Form.

Owner identity is `VoAuth.currentUser.id`. Draft scope also includes the API endpoint. Never use an anonymous shared owner.

`onComplete` runs only for an explicit Save/Submit. Use `onAutosaveComplete` for background cache/list updates, and never navigate from that callback. `onSave` transforms an immutable field snapshot into mutation variables; those prepared variables are persisted with the pending request and reused unchanged on retry. Form field normalization still applies, including entity fields and custom argument groups.

Existing operations need no client-side additions: the adapter adds the protocol fields/argument to the GraphQL AST. If passing `initialData` instead of loading the query, include `documentRevision` from the server. The server must implement the contract below; an unsupported entity fails visibly instead of silently falling back to unsafe autosave. Only TaskAnswer is supported. Page and all other entities retain their original server contracts. Enabling autosave on another form is unsupported and may fail.

## Browser persistence and scheduling

- Real IndexedDB transactions store owner/document-scoped drafts, revision and a pending request with UUID. Each editor instance has its own journal key, so tabs do not overwrite each other's journals.
- Local changes register immediately; superseded queued local writes may be skipped. The outgoing request is persisted before sending, when local storage is available.
- Debounce uses `autosaveInterval` with a maximum wait of 5 seconds, so continuous typing does not postpone saving forever. Background saves are single-flight and respect the scheduling interval. Save/Cancel drains the latest changes before reporting success or closing.
- Acknowledging sequence 12 never cleans sequence 13. Background replies never replace current editor text.
- A timeout or network failure retains the exact pending request for an idempotent retry, with exponential backoff up to 30 seconds. A 45-second request deadline prevents a permanently pending UI.
- Storage failures are visible. Server saves remain available, but the UI must not claim local durability.
- On reopen, unacknowledged drafts require an explicit recovery choice. Ambiguous requests retain their original ID/revision; known rejected conflicts can be explicitly rebased onto the newly loaded server version.
- Browser storage is device/origin-local and can be cleared. It is not a substitute for server storage. Draft text is never included in operational logs.

## Laravel contract

Implemented only for `ValidigTaskAnswer`, using `App\Services\DocumentSync`. The service remains separate because Task Answer uses it; there are no Page/CMS autosave adaptations.

```graphql
input DocumentSyncInput {
  requestId: ID!
  expectedRevision: String
}
# Add optional documentSync to create/update arguments.
# Add to the returned model type:
# documentRevision: String! @rename(attribute: "document_revision")
# documentSaveId: ID @rename(attribute: "document_save_id")
```

The service locks the entity, checks the expected revision, runs the normal authorized write, stores the receipt and commits atomically. A repeated UUID with the same input returns the original receipt; a reused UUID with different input is rejected. GraphQL error reason `DOCUMENT_CONFLICT` never permits a blind overwrite. Old clients may omit metadata and keep working; their updates still increment revisions, but do not themselves gain conflict detection.

Task Answer receipts use a separate table in the Validig database. The last 100 full model snapshots per entity are encrypted for recovery. Older snapshots are removed while lightweight receipt IDs remain to prevent duplicate creates. Replaying a receipt whose snapshot was pruned returns `DOCUMENT_RECEIPT_EXPIRED`. Recovery snapshots contain model attributes, not a full backup of related records. No restore UI or public history API is introduced.

## Validation and release

Prepared versions: `@vocollege/app` 0.0.180 and `@vocollege/components` 0.0.239; components requires app ^0.0.180. Local validation uses yalc. `.yalc` and `yalc.lock` are development artifacts and must not be committed or deployed. Consumers currently have local yalc overrides.

Deployment order:

1. Deploy Laravel and run only `database/migrations/validig/2026_10_07_150000_add_document_sync.php` on `vovalidig`. No new migration is needed on `voapp`. Do not enable the new client against an unmigrated backend. Existing clients still work with the additive server contract.
2. Publish app 0.0.180 **only when authorized**.
3. Remove components' local app override, install the published app ^0.0.180 as its devDependency, keep its peerDependency aligned, regenerate its lockfile and rebuild. Then publish components 0.0.239 only when authorized.
4. Remove yalc overrides from consumer apps, install the released versions with each app's package manager, commit manifests and lockfiles, build, then deploy the consumers.
5. Smoke-test an actual candidate session, including an iPad, before declaring the original incident resolved.

The isolated Chrome test uses the real DocumentSync and IndexedDB, with a deliberately simulated server. It verifies local draft recovery after reload, not the entire Validig browser/authentication flow. Real PostgreSQL tests cover transactions, two connections competing for a row lock, Lighthouse argument spreading/receipt fields, and Validig's actual TaskAnswer resolver. The normal local Validig database/browser smoke test is blocked by a pre-existing Docker port/network conflict (port 5432).

The repository-wide `lighthouse:validate-schema` command also reports existing schema errors unrelated to this contract, including duplicate `Page.url` and `User.validig`, reserved input `__typename`, duplicate `@can`, and misplaced `@rules`. `vo-validig` has no configured ESLint setup, so `yarn lint` opens the configuration prompt rather than performing a lint pass. Production builds/type checks are separate and were run.
