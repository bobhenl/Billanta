import { Injectable } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { IndexNowService } from "./indexnow.service";

/**
 * Twice an hour. Cheap when nothing changed: a few sitemap reads and one
 * table read, no POST. Off unless INDEXNOW_ENABLED (indexNowConfig).
 */
@Injectable()
export class IndexNowCron {
  constructor(private readonly service: IndexNowService) {}

  @Cron("0 7,37 * * * *")
  async run(): Promise<void> {
    await this.service.run();
  }
}
