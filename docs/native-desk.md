# Native 4AllPass desk on macOS

On this branch the macOS packaging command `npm run tauri:build` and the macOS desktop workflow select `native-desk`. The DMG step verifies the app signature and checks the compiled window and sidebar identifiers. It refuses to package an older mixed shell from an existing target directory. Windows and Linux retain their own build commands. A local macOS acceptance package does not establish a published release.

## Ownership

* The `native-desk` Cargo feature enables a bare macOS window. The existing Rust startup code retains single-instance ownership, child process checks, tray and magnet. No webview is constructed in this path. Tauri's WebKit linkage remains a transitive build dependency.
* [Host](../src-tauri/native/Host.swift) mounts the SwiftUI desk. The 171 pt top area follows the KiraBridge window. It consists of a 38 pt title strip with a centered magnet and both sidebar controls at the right, a 100 pt Family header and a short centered app toolbar with dividers. Each optional 293 pt rail owns its display selector. Both start closed and collapse when the center needs room. Active controls use the 4AllPass turquoise (#6be4f2) at 50% border opacity. The Family logos retain their product colors. The SwiftUI editor keeps Cancel and Save outside its scrolling form.
* [Engine](../src-tauri/native/Engine.swift) runs the existing client protocol bundle in a serial JavaScriptCore context. No HTML, DOM, URL navigation, React renderer or downloaded code is involved. Swift supplies random bytes, UTF-8 conversion, the TOTP signing primitive, storage and transport. The local service continues to store encrypted records. Only the account password enters account authentication. Unlock, recovery and sealing run in the client.
* The in-process [Rust adapter](../src-tauri/src/native_desk.rs) dispatches a fixed list of operations. The native window has no generic web invoke handler. The storage endpoint accepts a configured HTTPS origin or loopback HTTP. It rejects redirects and uses an ephemeral session without cookies. Provider checks, family switching and KirOS have independent existing Rust routes.
* The media renderer has a separate context with local drawing instructions. A ZIP supplies data to the existing validators. Stories, films and campaigns start paused. No playback clock runs on initial launch. Explicit playback starts a cancellable task scoped to the visible player. Changing tabs or closing a panel stops its audio and film. Imported media use generated filenames in a private temporary directory. No campaign code enters the vault context.
* The native profile under Application Support contains device identity, selected vault, endpoint, encrypted snapshot cache and revision pins. The importer checks the desktop origin, stages the SQLite file and any WAL under a private temporary directory and compares them with the source before opening the copy. The staged files can contain other WebKit records and are removed after the query. Only an allowlist of legacy keys is imported. The original store is left untouched. Bearer sessions are memory only. Do not copy the WebKit store or device records between machines. Do not roll back to an older client after a write without reconciling its freshness pins.

The native title bar places the language globe and settings gear before the two sidebar controls. The globe switches between German and English even while locked. The gear opens settings only from the unlocked home view. The center toolbar contains Vault, Browser, Access and Lock. The white 0.85 pt contour follows only the turquoise “Pass” glyphs.

## Local verification

From the repository root, use `bash src-tauri/native/tests/run.sh` with the packaged core present. It uses a fresh home, a separate local database and a dynamically assigned loopback port. It checks listener ownership and stops the test process group. The UI test routes mouse events to its own invisible titled window. Browser profile import, provider operations and agent work must use synthetic fixtures for unattended tests. Run `cargo check --locked --features native-desk` from src-tauri for the combined host. The existing web test suite remains relevant to the shared client modules.

## Integration checks

The packaged core supports `--kirabridge-issuer-status` for the public installation
fingerprint. Compare it with the enrolled KiraBridge installation before testing.
The private signing identity remains outside the app. A local pipe delivers a
signed acceptance to `--kirabridge-worker-submit`. The app requests a second
signature and deadline check via `--kirabridge-worker-review` before showing the
offer. Both stages consume their own nonce. A different body or prior review
invalidates the offer. A request ID is a lookup handle only.

For a protected worker, prepare one private lane file before submission. Its name
is the SHA-256 of the UTF-8 task ID plus the extension `.json` under the
worker inbox. Bind the exact model, agent, principal, task, provider body hash,
workflow and actor. The signed `worker_scope` must match that lane, the project,
the consumer and the account selected by the vault binding. A missing scope
cannot authorize a worker exchange. Waiting only opens a review. The vault
owner must confirm the displayed task before the signed deadline.

A task-wide start marker survives a new attempt ID. The core publishes each
completed file with an exclusive hard link. Read `--kirabridge-worker-status`
through a local pipe with the request, task and attempt IDs. A started request
without a final receipt remains unconfirmed. Never dispatch again to recover
a missing response. Accept success only when the signed request, answer,
provider generation and amount agree with the settled TollGate journal.
Independently verify the result event in the assigned ThreadDesk session.

Run the protected-executor tests with `KIRABRIDGE_SOURCE`, `KIROS_SOURCE` and
`TOLLGATE_SOURCE` pointing to the three source roots and TollGate's src on
PYTHONPATH. Verify that no integration was skipped. Synthetic provider evidence
does not establish a real charge. A live acceptance needs the matching unlocked
vault revision, account binding, provider generation and settled receipt.

The migration fixture seals a synthetic item, builds a legacy WebKit SQLite
store and starts a fresh client using the imported pins. It checks login,
unlock, item recovery, absence of plaintext test credentials in the persisted
profile and byte equality of the source store. Legacy snapshots and device keys
are not silently rewritten. A migration rehearsal must use a private copy.

## Release gaps

* Verify the native Apple credential association and existing device-unlock records. Do not treat an account session or a device identifier as proof of device unlock.
* Verify an end-to-end migration and a return path across both profile formats. The native path does not import IndexedDB device keys, cached legacy offline data or pending legacy journal entries.
* Compare the remaining recovery and maintenance journeys, local vault adoption, device rotation, broker and browser handoffs, remote Showbox programs and stored preferences. Do not infer production behavior from mock actions or local API tests.
* Validate the packaged window with mouse, keyboard, sleep and lock, including late replies, across supported macOS versions. Existing hybrid tests alone cannot establish native acceptance.

## Device sign-in acceptance

The macOS host must have a provisioning profile authorizing Associated Domains. The app ID authorized by the domain must match the signed product. The site's HTTPS certificate must validate for the configured relying party. Check the [Apple macOS capability table](https://developer.apple.com/help/account/reference/supported-capabilities-macos/) and [passkey integration guide](https://developer.apple.com/documentation/authenticationservices/supporting-passkeys) before enabling the flow. A certificate by itself does not establish this capability. Keep device sign-in unavailable until these checks, a test-account ceremony and compatibility checks succeed. Never change the relying party as a substitute for an existing association.
