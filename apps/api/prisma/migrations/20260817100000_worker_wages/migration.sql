-- CreateEnum
CREATE TABLE `WageRate` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `workerId` VARCHAR(191) NOT NULL,
    `productType` ENUM('PLAIN', 'DECORATED') NULL,
    `categoryId` VARCHAR(191) NULL,
    `designId` VARCHAR(191) NULL,
    `sizeId` VARCHAR(191) NULL,
    `colorId` VARCHAR(191) NULL,
    `productId` VARCHAR(191) NULL,
    `stageId` VARCHAR(191) NULL,
    `ratePerToda` DECIMAL(14, 2) NOT NULL,
    `effectiveFrom` DATETIME(3) NOT NULL,
    `effectiveTo` DATETIME(3) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `note` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `WageRate_tenantId_workerId_isActive_effectiveFrom_idx`(`tenantId`, `workerId`, `isActive`, `effectiveFrom`),
    INDEX `WageRate_tenantId_workerId_stageId_idx`(`tenantId`, `workerId`, `stageId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WagePayout` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `number` VARCHAR(40) NOT NULL,
    `workerId` VARCHAR(191) NOT NULL,
    `kind` ENUM('PAY', 'ADVANCE') NOT NULL,
    `method` ENUM('CASH', 'UPI', 'BANK') NOT NULL DEFAULT 'CASH',
    `amount` DECIMAL(14, 2) NOT NULL,
    `recoverAdvance` BOOLEAN NOT NULL DEFAULT false,
    `occurredAt` DATETIME(3) NOT NULL,
    `note` VARCHAR(500) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `reversedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `WagePayout_tenantId_number_key`(`tenantId`, `number`),
    INDEX `WagePayout_tenantId_workerId_occurredAt_idx`(`tenantId`, `workerId`, `occurredAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WageLedgerEntry` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `number` VARCHAR(40) NOT NULL,
    `workerId` VARCHAR(191) NOT NULL,
    `type` ENUM('EARNED', 'PAID', 'ADVANCE', 'ADVANCE_RECOVERY', 'ADJUSTMENT', 'REVERSAL') NOT NULL,
    `status` ENUM('DRAFT', 'POSTED', 'REVERSED') NOT NULL DEFAULT 'POSTED',
    `occurredAt` DATETIME(3) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `todas` DECIMAL(12, 4) NULL,
    `gandaPerToda` INTEGER NULL,
    `ratePerToda` DECIMAL(14, 2) NULL,
    `productType` ENUM('PLAIN', 'DECORATED') NULL,
    `productId` VARCHAR(191) NULL,
    `stageId` VARCHAR(191) NULL,
    `stockTransactionId` VARCHAR(191) NULL,
    `productionBatchEventId` VARCHAR(191) NULL,
    `productionSettlementId` VARCHAR(191) NULL,
    `wagePayoutId` VARCHAR(191) NULL,
    `reversalOfId` VARCHAR(191) NULL,
    `note` VARCHAR(500) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `postedAt` DATETIME(3) NULL,
    `reversedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `WageLedgerEntry_tenantId_number_key`(`tenantId`, `number`),
    INDEX `WageLedgerEntry_tenantId_workerId_occurredAt_idx`(`tenantId`, `workerId`, `occurredAt`),
    INDEX `WageLedgerEntry_tenantId_workerId_status_type_idx`(`tenantId`, `workerId`, `status`, `type`),
    INDEX `WageLedgerEntry_tenantId_stockTransactionId_idx`(`tenantId`, `stockTransactionId`),
    INDEX `WageLedgerEntry_tenantId_wagePayoutId_idx`(`tenantId`, `wagePayoutId`),
    INDEX `WageLedgerEntry_tenantId_reversalOfId_idx`(`tenantId`, `reversalOfId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `WageRate` ADD CONSTRAINT `WageRate_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageRate` ADD CONSTRAINT `WageRate_workerId_fkey` FOREIGN KEY (`workerId`) REFERENCES `Worker`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageRate` ADD CONSTRAINT `WageRate_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageRate` ADD CONSTRAINT `WageRate_designId_fkey` FOREIGN KEY (`designId`) REFERENCES `Design`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageRate` ADD CONSTRAINT `WageRate_sizeId_fkey` FOREIGN KEY (`sizeId`) REFERENCES `Size`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageRate` ADD CONSTRAINT `WageRate_colorId_fkey` FOREIGN KEY (`colorId`) REFERENCES `Color`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageRate` ADD CONSTRAINT `WageRate_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageRate` ADD CONSTRAINT `WageRate_stageId_fkey` FOREIGN KEY (`stageId`) REFERENCES `ProductionStage`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `WagePayout` ADD CONSTRAINT `WagePayout_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WagePayout` ADD CONSTRAINT `WagePayout_workerId_fkey` FOREIGN KEY (`workerId`) REFERENCES `Worker`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WagePayout` ADD CONSTRAINT `WagePayout_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_workerId_fkey` FOREIGN KEY (`workerId`) REFERENCES `Worker`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_stageId_fkey` FOREIGN KEY (`stageId`) REFERENCES `ProductionStage`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_stockTransactionId_fkey` FOREIGN KEY (`stockTransactionId`) REFERENCES `StockTransaction`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_productionBatchEventId_fkey` FOREIGN KEY (`productionBatchEventId`) REFERENCES `ProductionBatchEvent`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_productionSettlementId_fkey` FOREIGN KEY (`productionSettlementId`) REFERENCES `ProductionSettlement`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_wagePayoutId_fkey` FOREIGN KEY (`wagePayoutId`) REFERENCES `WagePayout`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_reversalOfId_fkey` FOREIGN KEY (`reversalOfId`) REFERENCES `WageLedgerEntry`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `WageLedgerEntry` ADD CONSTRAINT `WageLedgerEntry_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Existing Manager / Operator roles
UPDATE `Role`
SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'wages.view')
WHERE `name` = 'Manager'
  AND JSON_CONTAINS(`permissions`, '"wages.view"') = 0;

UPDATE `Role`
SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'wages.manage')
WHERE `name` = 'Manager'
  AND JSON_CONTAINS(`permissions`, '"wages.manage"') = 0;

UPDATE `Role`
SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'wages.pay')
WHERE `name` = 'Manager'
  AND JSON_CONTAINS(`permissions`, '"wages.pay"') = 0;

UPDATE `Role`
SET `permissions` = JSON_ARRAY_APPEND(`permissions`, '$', 'wages.view')
WHERE `name` = 'Operator'
  AND JSON_CONTAINS(`permissions`, '"wages.view"') = 0;
