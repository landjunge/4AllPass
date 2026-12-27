# ADR-017 — Public Showbox content transport

Status: accepted for the Showbox implementation in 4AllPass.

4AllPass keeps its existing browser and desktop network policy. A public
campaign request uses the bundled player's same-origin Web route or the owned
desktop API's existing loopback origin. For campaigns the API reads a single fixed HTTPS
Showbox origin and accepts only pointers, manifests, PNG images and MP4 videos
for the two 4AllPass channels. Requests are bounded, redirects fail, and the
API constructs every upstream GET locally. Vault state, account credentials,
incoming headers and caller-supplied URLs stay outside this path.
The packaged macOS sidecar uses the system CA bundle for the feed's TLS
verification, independently of the OpenSSL paths on the build machine.

The bundled player verifies manifest and media integrity before display. The
vault surface permits image and video blobs for these locally built objects.
It loads the same bundled code in the browser and Mac window. Availability of
the public content service has no bearing on the vault's local operation.

## Story extension

Only the two additional paths `4allpass/story/{de,en}.json` map to GitHub
raw content in the KirasShowbox main branch, under stories/4allpass/.
The API sends anonymous requests, refuses redirects and caps JSON at 64 KiB.
The player admits only validated text pairs for this product and locale.
No remote code, assets, caller URLs or vault values are part of this channel.
The main Tauri window can read the fixed local chapter token and mark Agent
Authority as next. The access prompt has no such permission.
