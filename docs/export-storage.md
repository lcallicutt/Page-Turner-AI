# Export Storage and Downloads

Generated files are not stored in PostgreSQL. A 20MB PDF in a row is a
row nobody can select casually, a backup nobody wants, and a connection
held open for the length of a transfer.

## The interface

`lib/exports/storage.ts` defines `ExportStorage` — `put`, `get`,
`delete` — with two implementations chosen by environment:

| Implementation      | When                            |
| ------------------- | ------------------------------- |
| `VercelBlobStorage` | `BLOB_READ_WRITE_TOKEN` is set  |
| `LocalStorage`      | otherwise; `EXPORT_STORAGE_DIR` |

`setExportStorageForTesting()` exists so tests can substitute an
in-memory implementation without touching a filesystem or a network.

## Blobs are private

`VercelBlobStorage` uploads with `access: "private"`. A public blob URL
is a permanent, unauthenticated link to an unpublished book — one that
would remain live if it ever leaked, and would be indexed if it were ever
posted anywhere.

Files are never served from a storage URL. They are streamed through the
app.

## `LocalStorage` is path-traversal guarded

The resolved absolute path must sit inside the configured root, checked
after resolution rather than by inspecting the key. Checking the key
before resolution is how `..%2F..%2Fetc%2Fpasswd` gets through.

## File naming

`lib/exports/file-naming.ts`:

- `slugifyTitle` strips apostrophes **first**, then collapses remaining
  non-alphanumerics — so "Manager's Guide" becomes `managers-guide`
  rather than `manager-s-guide`.
- Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`…)
  are prefixed, because a file named `CON.docx` is a problem on the
  author's machine, not ours.
- `buildStorageKey` collapses runs of dots (`.replace(/\.{2,}/g, ".")`).
  Without it, a crafted title produced `....passwd`.
- `contentDisposition` quotes and escapes the filename, and supplies the
  RFC 5987 `filename*` form for non-ASCII titles.

## The download endpoint

`GET /api/exports/[exportId]/download`:

1. Session-derived user id. No id is accepted from the request.
2. `findOwnedExport(exportId, userId)` — ownership is a WHERE predicate,
   so another author's export is indistinguishable from a missing one.
3. Streams the bytes with `Content-Type` from the export type,
   `Content-Disposition: attachment`, and
   `Cache-Control: private, no-store`.

`no-store` matters: this is an unpublished manuscript, and a shared or
proxy cache holding a copy is exactly the leak the private-blob decision
exists to prevent.

The route is inside the `middleware.ts` matcher, so an unauthenticated
request is refused at the edge before any handler runs.

## Retention

`export_jobs.expiresAt` exists for a future cleanup job. Nothing deletes
files automatically today, and no expiry is advertised to authors —
promising a retention window the product does not enforce would be worse
than saying nothing.
