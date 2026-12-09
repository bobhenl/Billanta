import { createHash, createHmac } from "node:crypto";
import { requestPublicUrl } from "../../integrations/public-url";
import type { BackupStorage, StoredFile } from "./storage";

/** Where an S3-compatible bucket lives. Not secret, shown in the dashboard. */
export interface S3Settings {
  /** `https://s3.eu-central-1.amazonaws.com`, `https://<account>.r2.cloudflarestorage.com`, … */
  endpoint: string;
  region: string;
  bucket: string;
  /** Folder inside the bucket, "" or ending with "/". */
  prefix: string;
  /** `https://endpoint/bucket/key` instead of `https://bucket.endpoint/key`. */
  pathStyle: boolean;
}

export interface S3Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

export type S3Http = (url: string, init: { method: string; headers: Record<string, string>; body?: Buffer }) => Promise<{ status: number; body: Buffer }>;

/** Tenant-supplied endpoint: the same public-address checks as webhooks, no redirects. */
const publicHttp: S3Http = (url, init) => requestPublicUrl(url, init, 300_000);

const sha256Hex = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data, "utf8").digest();

/** RFC 3986 encoding as SigV4 wants it (unreserved: A-Z a-z 0-9 - _ . ~). */
export const awsEncode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Sorted, RFC 3986-encoded query string: signed as is and sent as is, so the two cannot differ. */
export function canonicalQuery(url: URL): string {
  return [...url.searchParams.entries()]
    .map(([k, v]) => [awsEncode(k), awsEncode(v)] as const)
    .sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
}

/**
 * AWS Signature Version 4 for S3, written out so we need no SDK. Every
 * S3-compatible service (AWS, Backblaze B2, Cloudflare R2, Wasabi, MinIO)
 * accepts it. Returns the headers to send, `Authorization` included.
 */
export function signS3Request(input: {
  method: string;
  url: URL;
  region: string;
  credentials: S3Credentials;
  headers?: Record<string, string>;
  payloadHash: string;
  now: Date;
}): Record<string, string> {
  const amzDate = input.now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = amzDate.slice(0, 8);
  const headers: Record<string, string> = {
    ...Object.fromEntries(Object.entries(input.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v.trim()])),
    host: input.url.host,
    "x-amz-content-sha256": input.payloadHash,
    "x-amz-date": amzDate,
  };
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((n) => `${n}:${headers[n]!.replace(/\s+/g, " ")}\n`).join("");
  const signedHeaders = names.join(";");
  const canonicalPath = input.url.pathname
    .split("/")
    .map((seg) => awsEncode(decodeURIComponent(seg)))
    .join("/");
  const query = canonicalQuery(input.url);
  const canonicalRequest = [input.method, canonicalPath || "/", query, canonicalHeaders, signedHeaders, input.payloadHash].join("\n");
  const scope = `${day}/${input.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${input.credentials.secretAccessKey}`, day), input.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${input.credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

/** The URL of an object (or of the bucket for `key = ""`). */
export function s3ObjectUrl(settings: S3Settings, key: string): URL {
  const base = new URL(settings.endpoint);
  const path = key.split("/").map(awsEncode).join("/");
  if (settings.pathStyle) return new URL(`${base.protocol}//${base.host}/${awsEncode(settings.bucket)}/${path}`);
  return new URL(`${base.protocol}//${settings.bucket}.${base.host}/${path}`);
}

const xmlText = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[e]!);

/** Keys and the continuation token from a ListObjectsV2 response. */
export function parseListObjects(xml: string): { keys: string[]; next: string | null } {
  const keys = [...xml.matchAll(/<Contents>[\s\S]*?<Key>([\s\S]*?)<\/Key>[\s\S]*?<\/Contents>/g)].map((m) => xmlText(m[1]!));
  const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const next = truncated ? (xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)?.[1] ?? null) : null;
  return { keys, next: next ? xmlText(next) : null };
}

/** AWS answers with an XML `<Code>`; it reads better in the run log than the whole body. */
function s3Error(what: string, res: { status: number; body: Buffer }): Error {
  const text = res.body.toString("utf8");
  const code = text.match(/<Code>([^<]+)<\/Code>/)?.[1];
  return new Error(`${what} failed: HTTP ${res.status}${code ? ` ${code}` : ""}`);
}

/** A bucket on any S3-compatible storage. Objects go under `prefix`. */
export class S3Storage implements BackupStorage {
  constructor(
    private readonly settings: S3Settings,
    private readonly credentials: S3Credentials,
    private readonly http: S3Http = publicHttp,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  private async send(method: string, url: URL, what: string, body?: Buffer, extra: Record<string, string> = {}) {
    const headers = signS3Request({
      method,
      url,
      region: this.settings.region,
      credentials: this.credentials,
      headers: extra,
      payloadHash: sha256Hex(body ?? Buffer.alloc(0)),
      now: this.clock(),
    });
    const query = canonicalQuery(url);
    const res = await this.http(`${url.origin}${url.pathname}${query ? `?${query}` : ""}`, { method, headers, body });
    if (res.status < 200 || res.status >= 300) throw s3Error(what, res);
    return res;
  }

  private listUrl(maxKeys: number, token: string | null): URL {
    const url = s3ObjectUrl(this.settings, "");
    url.searchParams.set("list-type", "2");
    url.searchParams.set("max-keys", String(maxKeys));
    url.searchParams.set("prefix", this.settings.prefix);
    if (token) url.searchParams.set("continuation-token", token);
    return url;
  }

  async upload(name: string, data: Buffer, contentType: string): Promise<void> {
    await this.send("PUT", s3ObjectUrl(this.settings, `${this.settings.prefix}${name}`), "S3 upload", data, { "content-type": contentType });
  }

  async list(): Promise<StoredFile[]> {
    const files: StoredFile[] = [];
    let token: string | null = null;
    do {
      const res = await this.send("GET", this.listUrl(1000, token), "S3 list");
      const page = parseListObjects(res.body.toString("utf8"));
      for (const key of page.keys) {
        const name = key.slice(this.settings.prefix.length);
        // Only the folder itself, not sub-folders.
        if (name && !name.includes("/")) files.push({ id: key, name });
      }
      token = page.next;
    } while (token);
    return files;
  }

  async remove(file: StoredFile): Promise<void> {
    await this.send("DELETE", s3ObjectUrl(this.settings, file.id), "S3 delete");
  }

  /** Listing needs the same key and bucket as an upload, and retention needs list permission anyway. */
  async test(): Promise<void> {
    await this.send("GET", this.listUrl(1, null), "S3");
  }
}
