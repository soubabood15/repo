# File organization validation

- Public page URLs remain at the repository root.
- Browser scripts, CSS, and images are grouped in assets/; backend/shared modules are in server/.
- UCM downloads and package source are grouped in downloads/ucm/.
- Retired Padel source, installers, and feature tests were removed. The applied SQL migration remains as database history; the cancellation response remains HTTP 410.
- Older UCM installers and generated update staging directories were removed. The current v7 archive and package source used by the tests remain.
- Local SQL/CSV migration exports were moved to backups/migration-inputs/ and remain excluded from Git.
- Existing unpublished eBook edits were preserved locally. The prepared release changes only its resource paths.

Validation:

- Local HTML, CSS and JavaScript import references resolve using scripts/check-local-links.mjs.
- Grouped JavaScript syntax checks pass.
- Cloudflare Worker dry-run bundle completed (210.25 KiB).
- Local tests before: 162 total, 156 pass, 6 fail. After removing 11 retired Padel tests: 151 total, 145 pass, the same 6 fail, with no new failing test names.
- Prepared release tests: 151 total, 146 pass, 5 existing failures. The additional local failure belongs to the pre-existing unpublished eBook changes.
- Existing failure areas: eBook history bootstrap (local only), performance attendance display, queue attendance mode, expanded CDR pagination, live installer module hashes, and the TLS socket test denied loopback listening by the sandbox.

Publication was not completed: automatic approval review rejected the broad production deployment while existing tests fail. The prepared release is retained in /tmp/icon7-padel-release-20261021 pending approval.

Supabase cleanup requested subsequently:

- Removed retired Supabase Edge Functions and security SQL directory.
- Removed the completed one-off Supabase-to-D1 conversion script.
- Deleted local Supabase SQL exports and their generated migration staging directory at the user’s explicit request. Cloudflare migrations/ and the local attendance CSV exports remain.
- All active application API origins point to the Cloudflare Worker. The browser SDK still supplies the client interface used by active authentication, database and storage screens against that Worker; it was not deleted as unused code.
