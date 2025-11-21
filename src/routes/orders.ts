// backend/src/routes/orders.ts - V2 ВИПРАВЛЕНО

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, AuthRequest, authorizeRoles } from '../middleware/auth';
import { Decimal } from '@prisma/client/runtime/library';
import { HttpError } from '../utils/httpError';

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
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

      const orders = await prisma.order.findMany({
        where: {
          userId,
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
        orderBy: {
          orderedAt: 'desc',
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
  authorizeRoles('CUSTOMER', 'ADMIN'),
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

      const order = await prisma.$transaction(async tx => {
        const totalAmount: Decimal = games.reduce(
          (sum: Decimal, game) => sum.add(game.price),
          new Decimal(0)
        );

        const library = await tx.library.upsert({
          where: { userId },
          update: {},
          create: { userId },
        });

        const alreadyOwned = await tx.libraryGame.findMany({
          where: {
            libraryId: library.id,
            gameId: {
              in: gameIds,
            },
          },
          include: {
            game: true,
          },
        });

        if (alreadyOwned.length > 0) {
          const ownedTitles = alreadyOwned.map(entry => entry.game.title).join(', ');
          throw new HttpError(400, `You already own: ${ownedTitles}`);
        }

        const createdOrder = await tx.order.create({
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

        await tx.libraryGame.createMany({
          data: games.map(game => ({
            libraryId: library.id,
            gameId: game.id,
            purchasedAt: createdOrder.orderedAt,
          })),
          skipDuplicates: true,
        });

        await tx.wishlistItem.deleteMany({
          where: {
            userId,
            gameId: {
              in: gameIds,
            },
          },
        });

        return createdOrder;
      });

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
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const requesterId = req.user!.userId;
      const isAdmin = req.user!.role === 'ADMIN';
      const { id } = req.params;

      const order = await prisma.order.findFirst({
        where: {
          id,
          ...(isAdmin ? {} : { userId: requesterId }),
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