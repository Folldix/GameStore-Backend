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

      const totalAmount: Decimal = games.reduce(
        (sum: Decimal, game) => sum.add(game.price),
        new Decimal(0)
      );
      
      const order = await prisma.order.create({
        data: {
          userId,
          totalAmount,
          orderStatus: 'PENDING',
          paymentMethod: 'CREDIT_CARD',
          items: { // v2: orderItems (не items)
            create: games.map(game => ({
              gameId: game.id,
              price: game.price,
            })),
          },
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