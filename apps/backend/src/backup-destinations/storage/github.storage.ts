import { type BackupStorage, defaultFetch, ensureOk, type HttpFetch, type StoredFile } from "./storage";

export interface GitHubSettings {
  owner: string;
  repo: string;
}

const API = "https://api.github.com";

/** The tag of a backup's release: its file name without extensions (`billanta-zaloha-<stamp>`). */
export const releaseTag = (filename: string) => filename.replace(/\.(json|db|zip)(\.age)?$/, "");

/**
 * Backups in a private GitHub repository, as **release assets**, not commits.
 *
 * Why releases: every committed backup would stay in the git history forever
 * (a 50 MB archive a day is gigabytes within months), GitHub rejects files
 * over 100 MB in a push, and keeping "only the latest N" would need a force
 * push that rewrites history. A release asset can be up to 2 GiB, is not
 * part of the history, and deleting the release really frees the space, so
 * retention is just "delete releases beyond N". Assets of a private repo are
 * as private as its code.
 *
 * Token: a fine-grained personal access token limited to that one repo with
 * "Contents: Read and write" (releases need it; "Metadata: Read" comes with
 * it). The repo must have at least one commit, a release tag points at it.
 * The repo is checked to be private before every upload: a backup is never
 * published to a public repo, even if someone flips its visibility later.
 */
export class GitHubReleasesStorage implements BackupStorage {
  constructor(
    private readonly settings: GitHubSettings,
    private readonly token: string,
    private readonly http: HttpFetch = defaultFetch,
  ) {}

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      Authorization: `Bearer ${this.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "billanta-backup",
      ...extra,
    };
  }

  private repoPath(): string {
    return `/repos/${encodeURIComponent(this.settings.owner)}/${encodeURIComponent(this.settings.repo)}`;
  }

  /** Refuses a public repo and a token that cannot write to it. */
  async assertPrivateRepo(): Promise<void> {
    const res = await ensureOk(await this.http(`${API}${this.repoPath()}`, { headers: this.headers() }), "GitHub repository");
    const repo = (await res.json()) as { private?: boolean; permissions?: { push?: boolean } };
    if (repo.private !== true) throw new Error("github_repo_not_private");
    if (repo.permissions && repo.permissions.push === false) throw new Error("github_token_read_only");
  }

  async upload(name: string, data: Buffer, contentType: string): Promise<void> {
    await this.assertPrivateRepo();
    const created = await ensureOk(
      await this.http(`${API}${this.repoPath()}/releases`, {
        method: "POST",
        headers: this.headers({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          tag_name: releaseTag(name),
          name,
          body: "Billanta backup. Download the asset below.",
          draft: false,
          prerelease: false,
          make_latest: "false",
        }),
      }),
      "GitHub release",
    );
    const release = (await created.json()) as { id: number };
    try {
      await ensureOk(
        await this.http(`https://uploads.github.com${this.repoPath()}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, {
          method: "POST",
          headers: this.headers({ "Content-Type": contentType }),
          body: data,
        }),
        "GitHub asset upload",
      );
    } catch (err) {
      // An empty release would count against retention and hide nothing useful.
      await this.remove({ id: `${release.id}:${releaseTag(name)}`, name }).catch(() => undefined);
      throw err;
    }
  }

  async list(): Promise<StoredFile[]> {
    const files: StoredFile[] = [];
    for (let page = 1; page <= 50; page++) {
      const res = await ensureOk(
        await this.http(`${API}${this.repoPath()}/releases?per_page=100&page=${page}`, { headers: this.headers() }),
        "GitHub releases",
      );
      const releases = (await res.json()) as Array<{ id: number; name: string | null; tag_name: string }>;
      for (const r of releases) if (r.name) files.push({ name: r.name, id: `${r.id}:${r.tag_name}` });
      if (releases.length < 100) break;
    }
    return files;
  }

  async remove(file: StoredFile): Promise<void> {
    const [id, tag] = file.id.split(/:(.*)/s) as [string, string];
    await ensureOk(await this.http(`${API}${this.repoPath()}/releases/${id}`, { method: "DELETE", headers: this.headers() }), "GitHub release delete");
    // Deleting a release keeps its tag; the tag alone is tiny, but leave nothing behind.
    const tagRes = await this.http(`${API}${this.repoPath()}/git/refs/tags/${encodeURIComponent(tag)}`, { method: "DELETE", headers: this.headers() });
    if (!tagRes.ok && tagRes.status !== 404 && tagRes.status !== 422) await ensureOk(tagRes, "GitHub tag delete");
  }

  async test(): Promise<void> {
    await this.assertPrivateRepo();
    await ensureOk(await this.http(`${API}${this.repoPath()}/releases?per_page=1`, { headers: this.headers() }), "GitHub releases");
  }
}
