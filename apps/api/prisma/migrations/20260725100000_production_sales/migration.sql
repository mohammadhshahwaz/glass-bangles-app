-- AlterTable
ALTER TABLE `Tenant` ADD COLUMN `factoryGandaPerToda` INTEGER NOT NULL DEFAULT 78;

-- AlterTable
ALTER TABLE `StockLocation` MODIFY `type` ENUM('CONTROL', 'FACTORY', 'WAREHOUSE', 'WORKER_WIP', 'REJECT', 'PROCESS_LOSS', 'DISPATCH') NOT NULL;

-- AlterTable
ALTER TABLE `StockTransaction` MODIFY `type` ENUM('OPENING', 'PURCHASE', 'ISSUE_TO_WORKER', 'RECEIVE_FROM_WORKER', 'STAGE_TRANSFER', 'CONVERSION', 'ADJUSTMENT', 'SALE', 'RETURN', 'REVERSAL', 'PRODUCTION_START', 'PRODUCTION_HANDOFF', 'PRODUCTION_FINISH') NOT NULL;

-- CreateTable
CREATE TABLE `ProductionBatch` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `number` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `judaiyaId` VARCHAR(191) NOT NULL,
    `currentWorkerId` VARCHAR(191) NOT NULL,
    `currentStageId` VARCHAR(191) NOT NULL,
    `status` ENUM('DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'IN_PROGRESS',
    `issuedTodas` INTEGER NOT NULL,
    `factoryGandaPerToda` INTEGER NOT NULL,
    `stockGandaPerToda` INTEGER NOT NULL,
    `issuedPieces` INTEGER NOT NULL,
    `finishedTodas` INTEGER NULL,
    `finishedPieces` INTEGER NULL,
    `allowancePieces` INTEGER NULL,
    `shortfallPieces` INTEGER NULL,
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,
    `note` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ProductionBatch_tenantId_number_key`(`tenantId`, `number`),
    INDEX `ProductionBatch_tenantId_status_startedAt_idx`(`tenantId`, `status`, `startedAt`),
    INDEX `ProductionBatch_tenantId_judaiyaId_startedAt_idx`(`tenantId`, `judaiyaId`, `startedAt`),
    INDEX `ProductionBatch_tenantId_currentStageId_status_idx`(`tenantId`, `currentStageId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductionBatchEvent` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `batchId` VARCHAR(191) NOT NULL,
    `type` ENUM('START', 'HANDOFF', 'FINISH') NOT NULL,
    `fromStageId` VARCHAR(191) NULL,
    `toStageId` VARCHAR(191) NULL,
    `workerId` VARCHAR(191) NULL,
    `transactionId` VARCHAR(191) NULL,
    `note` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProductionBatchEvent_tenantId_batchId_createdAt_idx`(`tenantId`, `batchId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductionSettlement` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `workerId` VARCHAR(191) NOT NULL,
    `periodStart` DATETIME(3) NOT NULL,
    `periodEnd` DATETIME(3) NOT NULL,
    `issuedTodas` INTEGER NOT NULL,
    `wipTodas` INTEGER NOT NULL,
    `finishedTodas` INTEGER NOT NULL,
    `varianceTodas` INTEGER NOT NULL,
    `decision` ENUM('NONE', 'CUT', 'FORGIVE', 'BONUS') NOT NULL DEFAULT 'NONE',
    `cutPercent` DECIMAL(5, 2) NULL,
    `amount` DECIMAL(14, 2) NULL,
    `note` VARCHAR(500) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ProductionSettlement_tenantId_periodStart_periodEnd_idx`(`tenantId`, `periodStart`, `periodEnd`),
    INDEX `ProductionSettlement_tenantId_workerId_createdAt_idx`(`tenantId`, `workerId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Customer` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `phone` VARCHAR(20) NULL,
    `address` VARCHAR(255) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Customer_tenantId_isActive_name_idx`(`tenantId`, `isActive`, `name`),
    UNIQUE INDEX `Customer_tenantId_name_key`(`tenantId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Sale` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `number` VARCHAR(191) NOT NULL,
    `customerId` VARCHAR(191) NOT NULL,
    `status` ENUM('POSTED', 'REVERSED') NOT NULL DEFAULT 'POSTED',
    `occurredAt` DATETIME(3) NOT NULL,
    `totalAmount` DECIMAL(14, 2) NOT NULL,
    `stockTransactionId` VARCHAR(191) NULL,
    `note` VARCHAR(500) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `reversedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Sale_stockTransactionId_key`(`stockTransactionId`),
    UNIQUE INDEX `Sale_tenantId_number_key`(`tenantId`, `number`),
    INDEX `Sale_tenantId_occurredAt_idx`(`tenantId`, `occurredAt`),
    INDEX `Sale_tenantId_customerId_occurredAt_idx`(`tenantId`, `customerId`, `occurredAt`),
    INDEX `Sale_tenantId_status_idx`(`tenantId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SaleLine` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `saleId` VARCHAR(191) NOT NULL,
    `productId` VARCHAR(191) NOT NULL,
    `quantityPieces` INTEGER NOT NULL,
    `unitPrice` DECIMAL(14, 2) NOT NULL,
    `lineAmount` DECIMAL(14, 2) NOT NULL,
    `enteredToda` INTEGER NULL,
    `enteredGanda` INTEGER NULL,
    `enteredPieces` INTEGER NULL,
    `enteredGandaPerToda` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SaleLine_tenantId_saleId_idx`(`tenantId`, `saleId`),
    INDEX `SaleLine_tenantId_productId_idx`(`tenantId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ProductionBatch` ADD CONSTRAINT `ProductionBatch_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProductionBatch` ADD CONSTRAINT `ProductionBatch_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProductionBatch` ADD CONSTRAINT `ProductionBatch_judaiyaId_fkey` FOREIGN KEY (`judaiyaId`) REFERENCES `Worker`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProductionBatch` ADD CONSTRAINT `ProductionBatch_currentWorkerId_fkey` FOREIGN KEY (`currentWorkerId`) REFERENCES `Worker`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProductionBatch` ADD CONSTRAINT `ProductionBatch_currentStageId_fkey` FOREIGN KEY (`currentStageId`) REFERENCES `ProductionStage`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `ProductionBatchEvent` ADD CONSTRAINT `ProductionBatchEvent_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProductionBatchEvent` ADD CONSTRAINT `ProductionBatchEvent_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `ProductionBatch`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProductionBatchEvent` ADD CONSTRAINT `ProductionBatchEvent_transactionId_fkey` FOREIGN KEY (`transactionId`) REFERENCES `StockTransaction`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `ProductionSettlement` ADD CONSTRAINT `ProductionSettlement_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProductionSettlement` ADD CONSTRAINT `ProductionSettlement_workerId_fkey` FOREIGN KEY (`workerId`) REFERENCES `Worker`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `ProductionSettlement` ADD CONSTRAINT `ProductionSettlement_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `Customer` ADD CONSTRAINT `Customer_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `Sale` ADD CONSTRAINT `Sale_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_stockTransactionId_fkey` FOREIGN KEY (`stockTransactionId`) REFERENCES `StockTransaction`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `SaleLine` ADD CONSTRAINT `SaleLine_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `SaleLine` ADD CONSTRAINT `SaleLine_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `Sale`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `SaleLine` ADD CONSTRAINT `SaleLine_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed factory / process / dispatch locations for existing tenants
INSERT INTO `StockLocation` (`id`, `tenantId`, `name`, `type`, `isActive`, `createdAt`, `updatedAt`)
SELECT REPLACE(UUID(), '-', ''), t.`id`, 'Factory Stock', 'FACTORY', true, NOW(3), NOW(3)
FROM `Tenant` t
WHERE NOT EXISTS (
  SELECT 1 FROM `StockLocation` l WHERE l.`tenantId` = t.`id` AND l.`type` = 'FACTORY'
);

INSERT INTO `StockLocation` (`id`, `tenantId`, `name`, `type`, `isActive`, `createdAt`, `updatedAt`)
SELECT REPLACE(UUID(), '-', ''), t.`id`, 'Process Allowance', 'PROCESS_LOSS', true, NOW(3), NOW(3)
FROM `Tenant` t
WHERE NOT EXISTS (
  SELECT 1 FROM `StockLocation` l WHERE l.`tenantId` = t.`id` AND l.`type` = 'PROCESS_LOSS'
);

INSERT INTO `StockLocation` (`id`, `tenantId`, `name`, `type`, `isActive`, `createdAt`, `updatedAt`)
SELECT REPLACE(UUID(), '-', ''), t.`id`, 'Dispatch', 'DISPATCH', true, NOW(3), NOW(3)
FROM `Tenant` t
WHERE NOT EXISTS (
  SELECT 1 FROM `StockLocation` l WHERE l.`tenantId` = t.`id` AND l.`type` = 'DISPATCH'
);

-- Add 78-ganda packing where missing
INSERT INTO `PackingType` (`id`, `tenantId`, `name`, `piecesPerGanda`, `gandaPerToda`, `isActive`, `createdAt`, `updatedAt`)
SELECT REPLACE(UUID(), '-', ''), t.`id`, '78 Ganda Toda', 4, 78, true, NOW(3), NOW(3)
FROM `Tenant` t
WHERE NOT EXISTS (
  SELECT 1 FROM `PackingType` p
  WHERE p.`tenantId` = t.`id` AND p.`piecesPerGanda` = 4 AND p.`gandaPerToda` = 78
);
