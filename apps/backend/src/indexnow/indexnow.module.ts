import { Module } from "@nestjs/common";
import { IndexNowCron } from "./indexnow.cron";
import { DbIndexNowStore, IndexNowService } from "./indexnow.service";

@Module({
  providers: [
    DbIndexNowStore,
    { provide: IndexNowService, useFactory: (store: DbIndexNowStore) => new IndexNowService(store), inject: [DbIndexNowStore] },
    IndexNowCron,
  ],
})
export class IndexNowModule {}
