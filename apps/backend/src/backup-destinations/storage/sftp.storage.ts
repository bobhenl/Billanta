import type { SftpBackupClient, SftpTarget } from "../sftp.client";
import type { BackupStorage, StoredFile } from "./storage";

/**
 * The SFTP client behind the common storage interface. The host key seen on
 * the first connection is handed to `onFingerprint` once, to be pinned; the
 * later calls of the same run then require that key.
 */
export class SftpStorage implements BackupStorage {
  constructor(
    private readonly client: SftpBackupClient,
    private target: SftpTarget,
    private readonly onFingerprint: (fingerprint: string) => Promise<void>,
  ) {}

  private async pin(fingerprint: string): Promise<void> {
    if (fingerprint && fingerprint !== this.target.fingerprint) {
      this.target = { ...this.target, fingerprint };
      await this.onFingerprint(fingerprint);
    }
  }

  async upload(name: string, data: Buffer): Promise<void> {
    const { fingerprint } = await this.client.upload(this.target, name, data);
    await this.pin(fingerprint);
  }

  async list(): Promise<StoredFile[]> {
    return (await this.client.list(this.target)).map((name) => ({ name, id: name }));
  }

  async remove(file: StoredFile): Promise<void> {
    await this.client.remove(this.target, file.id);
  }

  async test(): Promise<void> {
    const { fingerprint } = await this.client.test(this.target);
    await this.pin(fingerprint);
  }
}
