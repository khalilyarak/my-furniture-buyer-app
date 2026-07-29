const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("password123", 10);
  await prisma.user.upsert({
    where: { email: "buyer@example.com" },
    update: {},
    create: { email: "buyer@example.com", passwordHash, budget: 2000 },
  });

  const productCount = await prisma.product.count();
  if (productCount === 0) {
    await prisma.product.createMany({
      data: [
        { name: "Oak Dining Table", description: "Solid oak, seats 6.", price: 450, image: "/products/table.jpg", stock: 10 },
        { name: "Velvet Armchair", description: "Emerald velvet upholstery.", price: 320, image: "/products/armchair.jpg", stock: 15 },
        { name: "Modular Bookshelf", description: "5-tier oak veneer shelving.", price: 180, image: "/products/bookshelf.jpg", stock: 20 },
        { name: "Queen Bed Frame", description: "Walnut frame, slatted base.", price: 600, image: "/products/bed.jpg", stock: 8 },
        { name: "Standing Office Desk", description: "Height-adjustable, oak top.", price: 250, image: "/products/desk.jpg", stock: 12 },
        { name: "3-Seater Sofa", description: "Grey linen, oak legs.", price: 750, image: "/products/sofa.jpg", stock: 6 },
      ],
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
