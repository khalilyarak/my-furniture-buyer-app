-- Products no longer live in the local database — they're fetched live from
-- the external catalogue API. Order now stores a snapshot of the product
-- fields it needs instead of a foreign key to a local Product row.
-- Both tables were empty of real data at the time of this migration
-- (Order held only leftover manual test rows), so they're dropped and
-- recreated directly rather than migrated in place.

DROP TABLE "Order";
DROP TABLE "Product";

CREATE TABLE "Order" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "category" TEXT,
    "quantity" INTEGER NOT NULL,
    "total" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
