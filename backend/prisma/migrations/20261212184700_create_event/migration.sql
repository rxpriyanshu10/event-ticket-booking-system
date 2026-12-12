-- CreateTable
CREATE TABLE "Event" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "ticketPricePaise" INTEGER NOT NULL,
    "availableSeats" INTEGER NOT NULL,

    CONSTRAINT "Event_price_nonnegative" CHECK ("ticketPricePaise" >= 0),
    CONSTRAINT "Event_inventory_nonnegative" CHECK ("availableSeats" >= 0),
    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Event_code_key" ON "Event"("code");
