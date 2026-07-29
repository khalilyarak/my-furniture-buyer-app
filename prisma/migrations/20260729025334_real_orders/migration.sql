-- Orders are now placed for real through the furniture shop's own API
-- (see lib/catalogue.js#placeOrder / #getOrderHistory) rather than recorded
-- locally, so the local Order table is no longer needed.

DROP TABLE "Order";
