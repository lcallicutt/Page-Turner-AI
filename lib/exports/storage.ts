import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, normalize, resolve, sep } from "node:path";
import { tmpdir } from "node:os";

/**
 * Where generated export files live.
 *
 * An interface with two adapters rather than a direct call to a provider:
 * tests and local development must not need a cloud account, and the
 * choice of provider must not leak into the export pipeline.
 *
 * **Vercel Blob** is the production adapter. **Local filesystem** is used
 * for tests, local development, and anywhere the blob token is absent.
 *
 * One rule governs both: a stored file is private, and its location is
 * never guessable. Downloads go through an ownership-checked route
 * handler that streams the bytes — no public URL is ever minted or
 * stored, so possessing a link is not the same as being allowed to read
 * the book.
 */

export interface StoredFile {
  /** Opaque key. Meaningful only to the adapter that produced it. */
  key: string;
  size: number;
}

export interface ExportStorage {
  readonly name: "vercel-blob" | "local";
  put(key: string, bytes: Buffer, contentType: string): Promise<StoredFile>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

// ---------------------------------------------------------------------------
// Local filesystem
// ---------------------------------------------------------------------------

/**
 * Files under a single root directory.
 *
 * Every path is resolved and then checked to still be inside the root.
 * The keys we generate are already sanitized, but this is the layer where
 * a traversal would actually escape, so it refuses rather than trusting
 * its caller.
 */
class LocalStorage implements ExportStorage {
  readonly name = "local" as const;

  constructor(private readonly root: string) {}

  private resolveKey(key: string): string {
    const target = resolve(join(this.root, normalize(key)));
    const rootWithSep = resolve(this.root) + sep;
    if (!target.startsWith(rootWithSep)) {
      throw new Error("InvalidStorageKey");
    }
    return target;
  }

  async put(key: string, bytes: Buffer): Promise<StoredFile> {
    const path = this.resolveKey(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return { key, size: bytes.length };
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.resolveKey(key));
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await rm(this.resolveKey(key), { force: true });
    } catch {
      // Deleting something already gone is a success, not a failure.
    }
  }

  async exists(key: string): Promise<boolean> {
    return (await this.get(key)) !== null;
  }
}

// ---------------------------------------------------------------------------
// Vercel Blob
// ---------------------------------------------------------------------------

/**
 * Files in Vercel Blob, stored private.
 *
 * `access: "private"` on every write, and never "public". A public blob
 * gets a URL that anyone holding it can read forever, which for an
 * unpublished manuscript is exactly the wrong default — one forwarded
 * link would expose the whole book, with no way to revoke it. Private
 * blobs require the store token to read, so bytes come back through the
 * SDK on the server and are streamed to the author only after an
 * ownership check.
 */
class VercelBlobStorage implements ExportStorage {
  readonly name = "vercel-blob" as const;

  constructor(private readonly token: string) {}

  async put(key: string, bytes: Buffer, contentType: string): Promise<StoredFile> {
    const { put } = await import("@vercel/blob");
    const result = await put(key, bytes, {
      access: "private",
      token: this.token,
      contentType,
      // Our keys are already unique per export id, and a random suffix
      // would make the stored key differ from the file's real pathname.
      addRandomSuffix: false,
      cacheControlMaxAge: 0,
    });
    // The returned pathname is authoritative — store that, not our input.
    return { key: result.pathname, size: bytes.length };
  }

  async get(key: string): Promise<Buffer | null> {
    const { get } = await import("@vercel/blob");
    try {
      const result = await get(key, { access: "private", token: this.token });
      if (!result?.stream) return null;
      const chunks: Uint8Array[] = [];
      // @ts-expect-error the SDK returns a web ReadableStream, which is
      // async-iterable at runtime on Node 18+ even though the DOM lib's
      // type does not declare Symbol.asyncIterator.
      for await (const chunk of result.stream) chunks.push(chunk as Uint8Array);
      return Buffer.concat(chunks);
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    const { del } = await import("@vercel/blob");
    try {
      await del(key, { token: this.token });
    } catch {
      // Already gone is fine.
    }
  }

  async exists(key: string): Promise<boolean> {
    const { head } = await import("@vercel/blob");
    try {
      return Boolean(await head(key, { token: this.token }));
    } catch {
      return false;
    }
  }
}

// ---------------------------------------------------------------------------

let cached: ExportStorage | null = null;

/**
 * The configured storage.
 *
 * Falls back to local when `BLOB_READ_WRITE_TOKEN` is absent, so tests,
 * `next dev`, and preview deploys all work without a cloud account. The
 * fallback is logged once at startup rather than silently: a production
 * deployment that lost its token would otherwise write exports to a
 * container filesystem that vanishes on the next deploy, and nobody would
 * notice until an author clicked download.
 */
export function getExportStorage(): ExportStorage {
  if (cached) return cached;

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (token) {
    cached = new VercelBlobStorage(token);
  } else {
    const root = process.env.EXPORT_STORAGE_DIR ?? join(tmpdir(), "pageturner-exports");
    if (process.env.NODE_ENV === "production") {
      console.warn(
        "[export-storage] BLOB_READ_WRITE_TOKEN is not set. Exports are being written to " +
          "the local filesystem, which does not persist across deployments. Set the token " +
          "before authors rely on downloading their books.",
      );
    }
    cached = new LocalStorage(root);
  }
  return cached;
}

/** Tests swap the adapter; nothing in application code should call this. */
export function setExportStorageForTesting(storage: ExportStorage | null): void {
  cached = storage;
}

export { LocalStorage as LocalExportStorage };
