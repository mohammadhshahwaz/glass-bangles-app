-- CreateTable
CREATE TABLE `DesignColor` (
    `designId` VARCHAR(191) NOT NULL,
    `colorId` VARCHAR(191) NOT NULL,

    INDEX `DesignColor_colorId_idx`(`colorId`),
    PRIMARY KEY (`designId`, `colorId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `DesignColor` ADD CONSTRAINT `DesignColor_designId_fkey` FOREIGN KEY (`designId`) REFERENCES `Design`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `DesignColor` ADD CONSTRAINT `DesignColor_colorId_fkey` FOREIGN KEY (`colorId`) REFERENCES `Color`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
