# Existing installations

For the existing Debian installation, keep /opt/4allpass/docker-compose.yml,
project 4allpass and the volume 4allpass_fourallpass-postgres-data mounted at
/var/lib/postgresql/data. Run python3 /opt/4allpass/bin/verify-existing-stack.py
before and after each maintenance window. A missing or mismatched resource
blocks the update. Never create a replacement database to clear the error.
Confirm the active database and account mapping separately. An empty database
does not identify a user or authorize import.

Record the existing image IDs and configuration. Before any schema change,
stop writes, verify an isolated restore of the database and roles, and retain
the matching images. Limit service changes to the intended service. The proxy
may serve other applications. Never remove volumes during update or rollback.
On failure freeze writes and revert the image and compatible database together.

On macOS keep the existing Application Support/4AllPass database when present.
For a new profile use Application Support/KiraBridge Family/4AllPass.
The instance lock does not identify a database. Keep the matching Native profile
under Application Support/de.netzwerkpunkt.fourallpass and preserve the private
Family root. Before data changes, verify a consistent backup and restore with
the app closed. Application rollback copies alone are not data backups.

## New, independent installations only

The following example uses a different Compose project and volume. Never
apply it to the existing stack above.

## VPS layout — tools do not share a tree

**Host:** one machine. **Rule:** one product = one directory = one compose project = one or more origins. No shared Postgres, no shared Redis, no shared document root.

```text
/srv/netzwerkpunkt/
├── hub/www                      netzwerkpunkt.de          static hub
├── 4allpass/
│   ├── landing                  4allpass.netzwerkpunkt.de static HTML only
│   └── vault/                   vault.4allpass.netzwerkpunkt.de
│       ├── compose.yml          this repo: deploy/compose.yml
│       ├── .env                 secrets, never in git
│       └── data/                compose named volume (or bind)
├── tollgate/
│   ├── landing                  tollgate.netzwerkpunkt.de
│   └── app/                     later; ports 81xx
└── gnom-hub-v1/
    ├── landing                  gnom-hub-v1.netzwerkpunkt.de
    └── app/                     later; ports 82xx
```

## Origins (4AllPass)

| Origin | May serve | Must not |
|---|---|---|
| `netzwerkpunkt.de` | Hub index | Vault blobs, 4AllPass `/api` |
| `4allpass.netzwerkpunkt.de` | Product landing | `/api`, Postgres, Redis, PWA with session |
| `vault.4allpass.netzwerkpunkt.de` | PWA + `/api/v1` ciphertext | Marketing HTML from another product |

Landing and vault are **different TLS names**. XSS on the landing page must not see `4allpass.session`.

## Loopback ports (this host)

Do not publish these on `0.0.0.0`. Nginx terminates TLS.

| Product | API | Web |
|---|---|---|
| 4AllPass vault | `127.0.0.1:8000` | `127.0.0.1:8080` |
| Tollgate (reserved) | `127.0.0.1:8100` | `127.0.0.1:8180` |
| Gnom-Hub-V1 (reserved) | `127.0.0.1:8200` | `127.0.0.1:8280` |

Compose project name for this vault: `4allpass-vault`. Never `default`.

## Nginx

- One file per origin under `/etc/nginx/sites-enabled/`.
- `deploy/nginx-landing.conf` — static, `location /api { return 404; }`
- `deploy/nginx-vault.conf` — proxy to 8000/8080 only

## Init on the host

```sh
sudo bash deploy/init-tree.sh
```

Then copy landing HTML into `/srv/netzwerkpunkt/4allpass/landing`, copy this `deploy/` dir into `/srv/netzwerkpunkt/4allpass/vault`, add DNS `vault.4allpass` A/AAAA to the VPS, Certbot, `docker compose --project-name 4allpass-vault up -d`.

For this existing installation, deploy existing-volume.override.yml as
/opt/4allpass/docker-compose.override.yml. Compose must load both files.
Use the default file discovery in /opt/4allpass or specify both files in order.
Do not pass only -f docker-compose.yml. The external volume declaration
prevents Compose from creating an empty replacement if the volume is missing.
