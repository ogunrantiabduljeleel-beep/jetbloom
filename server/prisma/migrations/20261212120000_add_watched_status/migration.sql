-- AlterTable
ALTER TABLE "WatchlistItem" ADD COLUMN     "watched" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "watchedAt" TIMESTAMP(3);
