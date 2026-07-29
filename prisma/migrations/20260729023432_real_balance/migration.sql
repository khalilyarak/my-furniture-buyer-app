-- Budget is no longer tracked locally — it's fetched live from the
-- furniture shop's own balance/ledger endpoint (see
-- lib/catalogue.js#getUserBalance). User gets an externalUserId instead of
-- a local budget column. Order rows are cleared first since they're only
-- test data (the FK would otherwise block dropping User).

DELETE FROM "Order";
DROP TABLE "User";

CREATE TABLE "User" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "externalUserId" TEXT NOT NULL
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
