// backend/src/routes/cart.ts - НОВИЙ МАРШРУТ

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, AuthRequest, authorizeRoles } from '../middleware/auth';
import { HttpError } from '../utils/httpError';

const router = Router();
const prisma = new PrismaClient();

const addToCartSchema = z.object({
  gameId: z.string().uuid('Invalid game ID'),
});

// GET /api/cart - Get user's cart
router.get(
  '/',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

      const cart = await prisma.$transaction(async tx => {
        let existingCart = await tx.shoppingCart.findUnique({
          where: { userId },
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

        if (!existingCart) {
          existingCart = await tx.shoppingCart.create({
            data: {
              userId,
              totalAmount: 0,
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
        }

        const library = await tx.library.findUnique({
          where: { userId },
          include: {
            games: {
              select: {
                gameId: true,
              },
            },
          },
        });

        const ownedGameIds = new Set(
          library?.games.map(lg => lg.gameId) || []
        );

        const itemsToDelete: string[] = [];
        let totalToSubtract = 0;
        const filteredItems = existingCart.items.filter(item => {
          if (ownedGameIds.has(item.gameId)) {
            itemsToDelete.push(item.id);
            totalToSubtract += Number(item.price);
            return false;
          }
          return true;
        });

        if (itemsToDelete.length > 0) {
          await tx.cartItem.deleteMany({
            where: {
              id: {
                in: itemsToDelete,
              },
            },
          });

          const updatedCart = await tx.shoppingCart.update({
            where: { id: existingCart.id },
            data: {
              totalAmount: {
                decrement: totalToSubtract,
              },
            },
          });

          return {
            ...existingCart,
            items: filteredItems,
            totalAmount: updatedCart.totalAmount,
          };
        }

        return existingCart;
      });

      res.json(cart);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/cart/items - Add item to cart
router.post(
  '/items',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId } = addToCartSchema.parse(req.body);

      const cartItem = await prisma.$transaction(async tx => {
        let cart = await tx.shoppingCart.findUnique({
          where: { userId },
        });

        if (!cart) {
          cart = await tx.shoppingCart.create({
            data: {
              userId,
              totalAmount: 0,
            },
          });
        }

        const game = await tx.game.findUnique({
          where: { id: gameId },
        });

        if (!game) {
          throw new HttpError(404, 'Game not found');
        }

        const existingItem = await tx.cartItem.findFirst({
          where: {
            cartId: cart.id,
            gameId,
          },
        });

        if (existingItem) {
          throw new HttpError(400, 'Game already in cart');
        }

        const library = await tx.library.findUnique({
          where: { userId },
          include: {
            games: {
              where: { gameId },
            },
          },
        });

        if (library && library.games.length > 0) {
          throw new HttpError(400, 'You already own this game');
        }

        const price = game.discountPrice ?? game.price;

        const createdItem = await tx.cartItem.create({
          data: {
            cartId: cart.id,
            gameId,
            price,
          },
          include: {
            game: {
              include: {
                systemRequirements: true,
              },
            },
          },
        });

        await tx.shoppingCart.update({
          where: { id: cart.id },
          data: {
            totalAmount: {
              increment: price,
            },
          },
        });

        return createdItem;
      });

      res.status(201).json(cartItem);
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/cart/items/:itemId - Remove item from cart
router.delete(
  '/items/:itemId',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { itemId } = req.params;

      await prisma.$transaction(async tx => {
        const cartItem = await tx.cartItem.findUnique({
          where: { id: itemId },
          include: {
            cart: true,
          },
        });

        if (!cartItem) {
          throw new HttpError(404, 'Cart item not found');
        }

        if (cartItem.cart.userId !== userId) {
          throw new HttpError(403, 'Not your cart');
        }

        await tx.cartItem.delete({
          where: { id: itemId },
        });

        await tx.shoppingCart.update({
          where: { id: cartItem.cartId },
          data: {
            totalAmount: {
              decrement: cartItem.price,
            },
          },
        });
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/cart - Clear cart
router.delete(
  '/',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

      await prisma.$transaction(async tx => {
        const cart = await tx.shoppingCart.findUnique({
          where: { userId },
        });

        if (!cart) {
          throw new HttpError(404, 'Cart not found');
        }

        await tx.cartItem.deleteMany({
          where: { cartId: cart.id },
        });

        await tx.shoppingCart.update({
          where: { id: cart.id },
          data: { totalAmount: 0 },
        });
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

export default router;