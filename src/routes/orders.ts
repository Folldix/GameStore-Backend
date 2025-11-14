// backend/src/routes/orders.ts - V2 ВИПРАВЛЕНО

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { Decimal } from '@prisma/client/runtime/library';

const router = Router();
const prisma = new PrismaClient();

const checkoutSchema = z.object({
  items: z.array(
    z.object({
      gameId: z.string().uuid(),
    })
  ).min(1),
});

// GET /api/orders/my-orders - Get user's orders
router.get(
  '/my-orders',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

      const orders = await prisma.order.findMany({
        where: {
          userId,
        },
        include: {
          items: { // v2: orderItems (не items)
            include: {
              game: {
                include: {
                  systemRequirements: true,
                },
              },
            },
          },
        },
        orderBy: {
          orderedAt: 'desc', // v2: orderDate (не purchaseDate)
        },
      });

      res.json(orders);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/orders/checkout - Create new order
router.post(
  '/checkout',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { items } = checkoutSchema.parse(req.body);

      const gameIds = [...new Set(items.map(item => item.gameId))];

      const games = await prisma.game.findMany({
        where: {
          id: {
            in: gameIds,
          },
        },
      });

      if (games.length !== gameIds.length) {
        res.status(400).json({ error: 'One or more games not found' });
        return;
      }

      // Check if user already owns any of these games
      let userLibrary = await prisma.library.findUnique({
        where: { userId },
        include: {
          games: {
            where: {
              gameId: {
                in: gameIds,
              },
            },
          },
        },
      });

      if (userLibrary && userLibrary.games.length > 0) {
        const ownedGameIds = userLibrary.games.map(lg => lg.gameId);
        const ownedGames = games.filter(g => ownedGameIds.includes(g.id));
        res.status(400).json({ 
          error: `You already own: ${ownedGames.map(g => g.title).join(', ')}` 
        });
        return;
      }

      const totalAmount: Decimal = games.reduce(
        (sum: Decimal, game) => sum.add(game.price),
        new Decimal(0)
      );
      
      const order = await prisma.order.create({
        data: {
          userId,
          totalAmount,
          orderStatus: 'COMPLETED',
          paymentMethod: 'CREDIT_CARD',
          items: {
            create: games.map(game => ({
              gameId: game.id,
              price: game.price,
            })),
          },
        },
        include: {
          items: {
            include: {
              game: {
                include: {
                  systemRequirements: true,
                },
              },
            },
          },
        },
      });

      // Add games to user's library
      let library = await prisma.library.findUnique({
        where: { userId },
      });

      if (!library) {
        library = await prisma.library.create({
          data: { userId },
          include: {
            games: true,
          },
        });
      }

      // Add each game to library if not already there
      const libraryGamesToCreate = [];
      for (const game of games) {
        try {
          const existingLibraryGame = await prisma.libraryGame.findFirst({
            where: {
              libraryId: library!.id,
              gameId: game.id,
            },
          });

          if (!existingLibraryGame) {
            libraryGamesToCreate.push({
              libraryId: library!.id,
              gameId: game.id,
              purchasedAt: order.orderedAt,
            });
          }
        } catch (error) {
          // Silently continue if check fails
        }
      }

      // Create all library games in batch
      if (libraryGamesToCreate.length > 0) {
        try {
          await prisma.libraryGame.createMany({
            data: libraryGamesToCreate,
            skipDuplicates: true,
          });
        } catch (error) {
          // Don't fail the order if library update fails
        }
      }

      // Remove purchased games from wishlist
      for (const game of games) {
        try {
          await prisma.wishlistItem.deleteMany({
            where: {
              userId,
              gameId: game.id,
            },
          });
        } catch (error) {
          // Silently continue if deletion fails
        }
      }

      res.status(201).json(order);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/orders/:id - Get single order
router.get(
  '/:id',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { id } = req.params;

      const order = await prisma.order.findFirst({
        where: {
          id,
          userId,
        },
        include: {
          items: { // v2: orderItems
            include: {
              game: {
                include: {
                  systemRequirements: true,
                },
              },
            },
          },
        },
      });

      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      res.json(order);
    } catch (error) {
      next(error);
    }
  }
);

export default router;