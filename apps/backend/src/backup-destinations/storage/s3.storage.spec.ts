import { describe, expect, it } from "vitest";
import { parseListObjects, S3Storage, s3ObjectUrl, signS3Request } from "./s3.storage";

const EMPTY_SHA = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const awsExample = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" };

describe("signS3Request", () => {
  it("matches AWS's published GET Object example", () => {
    const headers = signS3Request({
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      region: "us-east-1",
      credentials: awsExample,
      headers: { Range: "bytes=0-9" },
      payloadHash: EMPTY_SHA,
      now: new Date("2013-05-24T00:00:00Z"),
    });
    expect(headers.authorization).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
        "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, " +
        "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
    expect(headers["x-amz-date"]).toBe("20130524T000000Z");
  });

  it("matches AWS's published ListObjects example (sorted, encoded query)", () => {
    const url = new URL("https://examplebucket.s3.amazonaws.com/?prefix=J&max-keys=2");
    const headers = signS3Request({ method: "GET", url, region: "us-east-1", credentials: awsExample, payloadHash: EMPTY_SHA, now: new Date("2013-05-24T00:00:00Z") });
    expect(headers.authorization).toContain("Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7");
  });
});

describe("s3ObjectUrl", () => {
  const base = { endpoint: "https://s3.eu-central-003.backblazeb2.com", region: "eu-central-003", bucket: "my-bucket", prefix: "", pathStyle: true };

  it("puts the bucket in the path or in the host name", () => {
    // SigV4 wants RFC 3986: encodeURIComponent alone leaves ( ) ! * as they are.
    expect(s3ObjectUrl(base, "zaloha(1)!.zip").pathname).toBe("/my-bucket/zaloha%281%29%21.zip");
    expect(s3ObjectUrl(base, "a b/c.zip").href).toBe("https://s3.eu-central-003.backblazeb2.com/my-bucket/a%20b/c.zip");
    expect(s3ObjectUrl({ ...base, pathStyle: false }, "c.zip").href).toBe("https://my-bucket.s3.eu-central-003.backblazeb2.com/c.zip");
  });
});

describe("parseListObjects", () => {
  it("reads keys and the continuation token, unescaping XML", () => {
    const xml =
      "<ListBucketResult><IsTruncated>true</IsTruncated><Contents><Key>b/a&amp;b.zip</Key><Size>1</Size></Contents>" +
      "<Contents><Key>b/c.zip</Key></Contents><NextContinuationToken>t&lt;1</NextContinuationToken></ListBucketResult>";
    expect(parseListObjects(xml)).toEqual({ keys: ["b/a&b.zip", "b/c.zip"], next: "t<1" });
  });

  it("ignores a token on the last page", () => {
    expect(parseListObjects("<IsTruncated>false</IsTruncated><NextContinuationToken>x</NextContinuationToken>").next).toBeNull();
  });
});

describe("S3Storage", () => {
  const settings = { endpoint: "https://s3.example.com", region: "auto", bucket: "bk", prefix: "billanta/", pathStyle: true };
  const creds = { accessKeyId: "AK", secretAccessKey: "SK" };
  const clock = () => new Date("2026-12-09T00:00:00Z");

  it("uploads under the prefix, signing the body hash", async () => {
    const calls: Array<{ url: string; init: { method: string; headers: Record<string, string> } }> = [];
    const s3 = new S3Storage(settings, creds, async (url, init) => (calls.push({ url, init }), { status: 200, body: Buffer.alloc(0) }), clock);
    await s3.upload("billanta-zaloha-1.zip", Buffer.from("abc"), "application/zip");
    expect(calls[0]!.url).toBe("https://s3.example.com/bk/billanta/billanta-zaloha-1.zip");
    expect(calls[0]!.init.headers["x-amz-content-sha256"]).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(calls[0]!.init.headers.authorization).toMatch(/SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date,/);
  });

  it("lists only direct children of the prefix across pages, sending the signed query", async () => {
    const urls: string[] = [];
    const pages = [
      "<IsTruncated>true</IsTruncated><Contents><Key>billanta/a.zip</Key></Contents><Contents><Key>billanta/sub/x.zip</Key></Contents><NextContinuationToken>n 1</NextContinuationToken>",
      "<IsTruncated>false</IsTruncated><Contents><Key>billanta/b.zip</Key></Contents>",
    ];
    const s3 = new S3Storage(settings, creds, async (url) => (urls.push(url), { status: 200, body: Buffer.from(pages[urls.length - 1]!) }), clock);
    expect(await s3.list()).toEqual([
      { id: "billanta/a.zip", name: "a.zip" },
      { id: "billanta/b.zip", name: "b.zip" },
    ]);
    expect(urls[1]).toBe("https://s3.example.com/bk/?continuation-token=n%201&list-type=2&max-keys=1000&prefix=billanta%2F");
  });

  it("reports the S3 error code", async () => {
    const s3 = new S3Storage(settings, creds, async () => ({ status: 403, body: Buffer.from("<Error><Code>SignatureDoesNotMatch</Code></Error>") }), clock);
    await expect(s3.test()).rejects.toThrow("S3 failed: HTTP 403 SignatureDoesNotMatch");
  });
});
