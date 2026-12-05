import { Module } from "@nestjs/common";
import { PayoutImportsController } from "./payout-imports.controller";
import { PayoutImportsService } from "./payout-imports.service";

@Module({
  controllers: [PayoutImportsController],
  providers: [PayoutImportsService],
})
export class PayoutImportsModule {}
