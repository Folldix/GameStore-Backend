import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/utils/auth';
import { CustomerLevel } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seeding...');

  // Clear existing data
  console.log('Clearing existing data...');
  await prisma.wishlistItem.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.promotionGame.deleteMany();
  await prisma.promotion.deleteMany();
  await prisma.review.deleteMany();
  await prisma.libraryGame.deleteMany();
  await prisma.library.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.cartItem.deleteMany();
  await prisma.shoppingCart.deleteMany();
  await prisma.systemRequirements.deleteMany();
  await prisma.game.deleteMany();
  await prisma.user.deleteMany();

  // Create admin user
  console.log('Creating admin user...');
  const adminPassword = await hashPassword('admin123');
  const admin = await prisma.user.create({
    data: {
      username: 'admin',
      email: 'admin@gamestore.com',
      passwordHash: adminPassword,
      userType: 'ADMIN',
      adminLevel: 1,
      permissions: ['ALL'],
      balance: 0,
    },
  });
  console.log(`✅ Admin created: ${admin.email}`);

  // Create regular users
  console.log('Creating regular users...');
  const userPassword = await hashPassword('user123');
  const user1 = await prisma.user.create({
    data: {
      username: 'john_doe',
      email: 'user@gamestore.com',
      passwordHash: userPassword,
      userType: 'CUSTOMER',
      customerLevel: CustomerLevel.BRONZE,
      loyaltyPoints: 150,
      balance: 100,
    },
  });

  const user2 = await prisma.user.create({
    data: {
      username: 'jane_smith',
      email: 'jane@gamestore.com',
      passwordHash: userPassword,
      userType: 'CUSTOMER',
      customerLevel: CustomerLevel.SILVER,
      loyaltyPoints: 500,
      balance: 250,
    },
  });
  console.log(`✅ Users created`);

  // Create libraries for users
  await prisma.library.create({ data: { userId: user1.id } });
  await prisma.library.create({ data: { userId: user2.id } });

  // Create games with system requirements
  console.log('Creating games...');
  
  const games = [
    {
      title: 'Cyber Warriors 2077',
      description: 'An open-world action game set in a dystopian future where you battle against corporate tyranny.',
      genre: 'Action',
      developer: 'CD Projekt Red',
      publisher: 'CD Projekt',
      releasedAt: new Date('2024-01-15'),
      price: 59.99,
      discountPrice: 49.99,
      rating: 4.5,
      downloadSize: BigInt(70000000000),
      coverImage: 'https://images.unsplash.com/photo-1538481199705-c710c4e965fc?w=400',
      screenshots: [
        'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=800',
        'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800',
      ],
      videoTrailer: 'https://www.youtube.com/watch?v=example',
      ageRating: '18+',
      systemRequirements: {
        minOS: 'Windows 10 64-bit',
        minProcessor: 'Intel Core i5-3570K or AMD FX-8310',
        minRAM: '8 GB',
        minStorage: '70 GB',
        minGraphics: 'NVIDIA GeForce GTX 780',
        recOS: 'Windows 10 64-bit',
        recProcessor: 'Intel Core i7-4790 or AMD Ryzen 3 3200G',
        recRAM: '16 GB',
        recStorage: '70 GB SSD',
        recGraphics: 'NVIDIA GeForce GTX 1060',
      },
    },
    {
      title: 'Dragon Quest Legends',
      description: 'Embark on an epic fantasy journey across mystical lands filled with dragons, magic, and ancient secrets.',
      genre: 'RPG',
      developer: 'Square Enix',
      publisher: 'Square Enix',
      releasedAt: new Date('2024-02-20'),
      price: 49.99,
      rating: 4.8,
      downloadSize: BigInt(50000000000),
      coverImage: 'https://images.unsplash.com/photo-1552820728-8b83bb6b773f?w=400',
      screenshots: ['https://images.unsplash.com/photo-1511512578047-dfb367046420?w=800'],
      ageRating: '12+',
      systemRequirements: {
        minOS: 'Windows 10 64-bit',
        minProcessor: 'Intel Core i3-2100 or AMD FX-6300',
        minRAM: '4 GB',
        minStorage: '50 GB',
        minGraphics: 'NVIDIA GeForce GTX 660',
        recOS: 'Windows 10/11 64-bit',
        recProcessor: 'Intel Core i5-6500 or AMD Ryzen 5 1600',
        recRAM: '8 GB',
        recStorage: '50 GB SSD',
        recGraphics: 'NVIDIA GeForce GTX 1060',
      },
    },
    {
      title: 'Space Odyssey',
      description: 'Explore the vast universe, discover new planets, and uncover the mysteries of deep space.',
      genre: 'Adventure',
      developer: 'Hello Games',
      publisher: 'Hello Games',
      releasedAt: new Date('2024-03-10'),
      price: 39.99,
      rating: 4.2,
      downloadSize: BigInt(15000000000),
      coverImage: 'https://images.unsplash.com/photo-1614732414444-096e5f1122d5?w=400',
      screenshots: [],
      ageRating: '7+',
      systemRequirements: {
        minOS: 'Windows 7 64-bit',
        minProcessor: 'Intel Core i3',
        minRAM: '8 GB',
        minStorage: '15 GB',
        minGraphics: 'NVIDIA GeForce GTX 480',
        recOS: 'Windows 10 64-bit',
        recProcessor: 'Intel Core i5',
        recRAM: '16 GB',
        recStorage: '15 GB',
        recGraphics: 'NVIDIA GeForce GTX 970',
      },
    },
  ];

  const createdGames = [];
  for (const gameData of games) {
    const { systemRequirements, ...game } = gameData;
    const createdGame = await prisma.game.create({
      data: {
        ...game,
        systemRequirements: {
          create: systemRequirements,
        },
      },
      include: {
        systemRequirements: true,
      },
    });
    createdGames.push(createdGame);
  }
  console.log(`✅ ${createdGames.length} games created`);

  // Create reviews
  console.log('Creating reviews...');
  await prisma.review.create({
    data: {
      userId: user1.id,
      gameId: createdGames[0].id,
      rating: 5,
      comment: 'Amazing game! The graphics and story are incredible.',
      isVerifiedPurchase: true,
      helpfulCount: 42,
    },
  });

  await prisma.review.create({
    data: {
      userId: user2.id,
      gameId: createdGames[0].id,
      rating: 4,
      comment: 'Great game but has some bugs that need fixing.',
      isVerifiedPurchase: false,
      helpfulCount: 15,
    },
  });

  // Create a promotion
  console.log('Creating promotion...');
  const promotion = await prisma.promotion.create({
    data: {
      title: 'Spring Sale',
      description: 'Get 20% off on selected games!',
      discountPercentage: 20,
      startAt: new Date(),
      endAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      isActive: true,
    },
  });

  // Link games to promotion
  await prisma.promotionGame.create({
    data: {
      promotionId: promotion.id,
      gameId: createdGames[0].id,
    },
  });

  // Create wishlist items for user2
  await prisma.wishlistItem.create({
    data: {
      userId: user2.id,
      gameId: createdGames[1].id,
    },
  });

  // Create a sample order for user1
  console.log('Creating sample order...');
  const order = await prisma.order.create({
    data: {
      userId: user1.id,
      totalAmount: 49.99,
      orderStatus: 'COMPLETED',
      paymentMethod: 'CREDIT_CARD',
      items: {
        create: [
          {
            gameId: createdGames[0].id,
            price: 49.99,
          },
        ],
      },
    },
  });

  // Create payment for order
  await prisma.payment.create({
    data: {
      orderId: order.id,
      amount: 49.99,
      paymentMethod: 'CREDIT_CARD',
      paymentStatus: 'COMPLETED',
      transactionId: 'TXN-' + Date.now(),
    },
  });

  // Add game to user1's library
  const user1Library = await prisma.library.findUnique({
    where: { userId: user1.id },
  });

  if (user1Library) {
    await prisma.libraryGame.create({
      data: {
        libraryId: user1Library.id,
        gameId: createdGames[0].id,
        playTime: 120, // 2 hours
        isInstalled: true,
        lastPlayedAt: new Date(),
      },
    });
  }

  // Create notifications
  console.log('Creating notifications...');
  await prisma.notification.create({
    data: {
      userId: user1.id,
      message: 'Your order has been completed successfully!',
      notificationType: 'ORDER_CONFIRMATION',
      isRead: false,
    },
  });

  await prisma.notification.create({
    data: {
      userId: user2.id,
      message: 'New game on your wishlist is on sale!',
      notificationType: 'PROMOTION',
      isRead: false,
    },
  });

  console.log('✅ Database seeding completed successfully!');
  console.log('\n📋 Test Credentials:');
  console.log('   Admin: admin@gamestore.com / admin123');
  console.log('   User1: user@gamestore.com / user123');
  console.log('   User2: jane@gamestore.com / user123');
}

main()
  .catch((e) => {
    console.error('❌ Error seeding database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });