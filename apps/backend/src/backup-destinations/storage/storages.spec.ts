import { describe, expect, it } from "vitest";
import { DropboxStorage } from "./dropbox.storage";
import { GitHubReleasesStorage, releaseTag } from "./github.storage";
import { GoogleDriveStorage } from "./google-drive.storage";
import { OneDriveStorage } from "./onedrive.storage";
import type { HttpFetch } from "./storage";

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A fetch that answers from `route` and records every request. No network. */
function fakeFetch(route: (call: Call) => { status?: number; json?: unknown } | undefined) {
  const calls: Call[] = [];
  const http: HttpFetch = async (url, init) => {
    const call: Call = { url, method: init?.method ?? "GET", headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body };
    calls.push(call);
    const answer = route(call) ?? {};
    return new Response(answer.json === undefined ? null : JSON.stringify(answer.json), { status: answer.status ?? 200 });
  };
  return { http, calls };
}

const client = { clientId: "id", clientSecret: "secret" };
const tokenAnswer = (call: Call) => (call.url.includes("token") ? { json: { access_token: "at-1" } } : undefined);

describe("GoogleDriveStorage", () => {
  it("refreshes once, then uploads into the folder and lists only backups there", async () => {
    const { http, calls } = fakeFetch((c) => tokenAnswer(c) ?? (c.url.includes("/drive/v3/files?") ? { json: { files: [{ id: "f1", name: "billanta-zaloha-x.zip" }] } } : undefined));
    const drive = new GoogleDriveStorage("rt", client, "folder'1", http);
    await drive.upload("billanta-zaloha-x.zip", Buffer.from("zip"), "application/zip");
    expect(await drive.list()).toEqual([{ id: "f1", name: "billanta-zaloha-x.zip" }]);
    expect(calls.filter((c) => c.url.includes("oauth2.googleapis.com/token"))).toHaveLength(1);
    const upload = calls.find((c) => c.url.includes("uploadType=multipart"))!;
    expect(upload.headers.Authorization).toBe("Bearer at-1");
    expect(String(upload.body)).toContain('"parents":["folder\'1"]');
    const q = new URL(calls.find((c) => c.url.startsWith("https://www.googleapis.com/drive/v3/files?"))!.url).searchParams.get("q");
    expect(q).toBe("name contains 'billanta-zaloha-' and trashed = false and 'folder\\'1' in parents");
  });

  it("reports a failed upload with the HTTP status", async () => {
    const { http } = fakeFetch((c) => tokenAnswer(c) ?? { status: 403, json: { error: "forbidden" } });
    await expect(new GoogleDriveStorage("rt", client, null, http).upload("a", Buffer.from(""), "x")).rejects.toThrow("HTTP 403");
  });
});

describe("DropboxStorage", () => {
  it("uploads a small file in one call into the app folder, escaping non-ASCII in the header", async () => {
    const { http, calls } = fakeFetch(tokenAnswer);
    await new DropboxStorage("rt", client, http).upload("záloha.zip", Buffer.from("abc"));
    const up = calls.find((c) => c.url.endsWith("/files/upload"))!;
    expect(up.headers["Dropbox-API-Arg"]).toBe('{"path":"/z\\u00e1loha.zip","mode":"add","autorename":true,"mute":true}');
  });

  it("splits a big file into an upload session with correct offsets", async () => {
    const { http, calls } = fakeFetch((c) => tokenAnswer(c) ?? (c.url.endsWith("/start") ? { json: { session_id: "s1" } } : undefined));
    const data = Buffer.from("0123456789");
    await new DropboxStorage("rt", client, http, 4, 5).upload("big.zip", data);
    const parts = calls.filter((c) => c.url.includes("upload_session"));
    expect(parts.map((c) => c.url.split("/2/files/upload_session/")[1])).toEqual(["start", "append_v2", "finish"]);
    expect(parts.map((c) => (c.body as Buffer).toString())).toEqual(["0123", "4567", "89"]);
    expect(JSON.parse(parts[1]!.headers["Dropbox-API-Arg"]!).cursor).toEqual({ session_id: "s1", offset: 4 });
    expect(JSON.parse(parts[2]!.headers["Dropbox-API-Arg"]!).cursor).toEqual({ session_id: "s1", offset: 8 });
  });

  it("lists files across pages and skips folders", async () => {
    const { http } = fakeFetch(
      (c) =>
        tokenAnswer(c) ??
        (c.url.endsWith("list_folder")
          ? { json: { entries: [{ ".tag": "file", name: "a.zip", path_lower: "/a.zip" }, { ".tag": "folder", name: "x", path_lower: "/x" }], cursor: "c1", has_more: true } }
          : { json: { entries: [{ ".tag": "file", name: "b.zip", path_lower: "/b.zip" }], cursor: "c2", has_more: false } }),
    );
    expect(await new DropboxStorage("rt", client, http).list()).toEqual([
      { name: "a.zip", id: "/a.zip" },
      { name: "b.zip", id: "/b.zip" },
    ]);
  });
});

describe("OneDriveStorage", () => {
  it("uploads in ranged chunks to the session URL without the bearer token", async () => {
    const { http, calls } = fakeFetch((c) => tokenAnswer(c) ?? (c.url.includes("createUploadSession") ? { json: { uploadUrl: "https://upload.example/s" } } : undefined));
    await new OneDriveStorage("rt", client, async () => undefined, http, 4).upload("b.zip", Buffer.from("0123456789"));
    expect(calls[1]!.url).toContain("/me/drive/special/approot:/b.zip:/createUploadSession");
    const puts = calls.filter((c) => c.url === "https://upload.example/s");
    expect(puts.map((c) => c.headers["Content-Range"])).toEqual(["bytes 0-3/10", "bytes 4-7/10", "bytes 8-9/10"]);
    expect(puts.every((c) => !("Authorization" in c.headers))).toBe(true);
  });

  it("stores a rotated refresh token, and only a new one", async () => {
    const saved: string[] = [];
    const rotating = fakeFetch((c) => (c.url.includes("token") ? { json: { access_token: "at", refresh_token: "rt-2" } } : undefined));
    await new OneDriveStorage("rt", client, async (t) => void saved.push(t), rotating.http).test();
    const same = fakeFetch((c) => (c.url.includes("token") ? { json: { access_token: "at", refresh_token: "rt" } } : undefined));
    await new OneDriveStorage("rt", client, async (t) => void saved.push(t), same.http).test();
    expect(saved).toEqual(["rt-2"]);
    expect(String(rotating.calls[0]!.body)).toContain("scope=offline_access+Files.ReadWrite.AppFolder");
  });

  it("lists files only, following nextLink", async () => {
    const { http } = fakeFetch(
      (c) =>
        tokenAnswer(c) ??
        (c.url === "https://next"
          ? { json: { value: [{ id: "2", name: "b.zip", file: {} }] } }
          : { json: { value: [{ id: "1", name: "a.zip", file: {} }, { id: "d", name: "dir", folder: {} }], "@odata.nextLink": "https://next" } }),
    );
    expect(await new OneDriveStorage("rt", client, async () => undefined, http).list()).toEqual([
      { id: "1", name: "a.zip" },
      { id: "2", name: "b.zip" },
    ]);
  });
});

describe("GitHubReleasesStorage", () => {
  const repo = (body: unknown) => (c: Call) => (c.url === "https://api.github.com/repos/acme/backups" ? { json: body } : undefined);

  it("names the release tag after the file without extensions", () => {
    expect(releaseTag("billanta-zaloha-2026-12-09T10-00-00-000Z.zip.age")).toBe("billanta-zaloha-2026-12-09T10-00-00-000Z");
    expect(releaseTag("billanta-zaloha-2026-12-09T10-00-00-000Z.db")).toBe("billanta-zaloha-2026-12-09T10-00-00-000Z");
  });

  it("refuses to upload to a public repository", async () => {
    const { http, calls } = fakeFetch(repo({ private: false, permissions: { push: true } }));
    await expect(new GitHubReleasesStorage({ owner: "acme", repo: "backups" }, "tok", http).upload("a.zip.age", Buffer.from("x"), "application/octet-stream")).rejects.toThrow(
      "github_repo_not_private",
    );
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("refuses a token that cannot write", async () => {
    const { http } = fakeFetch(repo({ private: true, permissions: { push: false } }));
    await expect(new GitHubReleasesStorage({ owner: "acme", repo: "backups" }, "tok", http).test()).rejects.toThrow("github_token_read_only");
  });

  it("creates a release that is never marked latest, then uploads the asset", async () => {
    const { http, calls } = fakeFetch((c) => repo({ private: true, permissions: { push: true } })(c) ?? (c.url.endsWith("/releases") ? { status: 201, json: { id: 7 } } : undefined));
    await new GitHubReleasesStorage({ owner: "acme", repo: "backups" }, "tok", http).upload("billanta-zaloha-1.zip.age", Buffer.from("x"), "application/octet-stream");
    const created = calls.find((c) => c.url.endsWith("/releases"))!;
    expect(JSON.parse(String(created.body))).toMatchObject({ tag_name: "billanta-zaloha-1", name: "billanta-zaloha-1.zip.age", make_latest: "false", draft: false });
    expect(calls.at(-1)!.url).toBe("https://uploads.github.com/repos/acme/backups/releases/7/assets?name=billanta-zaloha-1.zip.age");
    expect(calls.at(-1)!.headers.Authorization).toBe("Bearer tok");
  });

  it("deletes the empty release and its tag when the asset upload fails", async () => {
    const { http, calls } = fakeFetch(
      (c) =>
        repo({ private: true })(c) ??
        (c.url.endsWith("/releases") ? { status: 201, json: { id: 7 } } : c.url.includes("uploads.github.com") ? { status: 500 } : undefined),
    );
    await expect(new GitHubReleasesStorage({ owner: "acme", repo: "backups" }, "tok", http).upload("billanta-zaloha-1.zip.age", Buffer.from("x"), "x")).rejects.toThrow(
      "GitHub asset upload failed: HTTP 500",
    );
    expect(calls.filter((c) => c.method === "DELETE").map((c) => c.url)).toEqual([
      "https://api.github.com/repos/acme/backups/releases/7",
      "https://api.github.com/repos/acme/backups/git/refs/tags/billanta-zaloha-1",
    ]);
  });

  it("removes a release and tolerates an already missing tag", async () => {
    const { http } = fakeFetch((c) => (c.url.includes("/git/refs/") ? { status: 422 } : undefined));
    await expect(new GitHubReleasesStorage({ owner: "acme", repo: "backups" }, "tok", http).remove({ id: "7:billanta-zaloha-1", name: "x" })).resolves.toBeUndefined();
    const failing = fakeFetch((c) => (c.url.includes("/git/refs/") ? { status: 500 } : undefined));
    await expect(new GitHubReleasesStorage({ owner: "acme", repo: "backups" }, "tok", failing.http).remove({ id: "7:t", name: "x" })).rejects.toThrow("HTTP 500");
  });
});
