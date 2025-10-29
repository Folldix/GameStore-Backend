// backend/src/routes/orders.ts

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// Validation schema
const checkoutSchema = z.object({
  items: z.array(
    z.object({
      gameId: z.string().uuid('Invalid game ID'),
    })
  ).min(1, 'At least one item is required'),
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
          orderItems: {
            include: {
              game: {
                include: {
                  genre: true,
                },
              },
            },
          },
        },
        orderBy: {
          purchaseDate: 'desc',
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

      // Get unique game IDs
      const gameIds = [...new Set(items.map(item => item.gameId))];

      // Fetch all games
      const games = await prisma.game.findMany({
        where: {
          id: {
            in: gameIds,
          },
        },
      });

      // Validate all games exist
      if (games.length !== gameIds.length) {
        res.status(400).json({ error: 'One or more games not found' });
        return;
      }

      // Calculate total amount
      const totalAmount = games.reduce((sum, game) => sum + game.price, 0);

      // Create order with order items
      const order = await prisma.order.create({
        data: {
          userId,
          totalAmount,
          orderItems: {
            create: games.map(game => ({
              gameId: game.id,
              priceAtPurchase: game.price,
            })),
          },
        },
        include: {
          orderItems: {
            include: {
              game: {
                include: {
                  genre: true,
                },
              },
            },
          },
        },
      });

      res.status(201).json(order);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/orders/:id - Get single order (own orders only)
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
          userId, // Ensure user can only access their own orders
        },
        include: {
          orderItems: {
            include: {
              game: {
                include: {
                  genre: true,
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