// backend/src/routes/cart.ts - НОВИЙ МАРШРУТ

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

const addToCartSchema = z.object({
  gameId: z.string().uuid('Invalid game ID'),
});

// GET /api/cart - Get user's cart
router.get(
  '/',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

      let cart = await prisma.shoppingCart.findUnique({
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

      // Create cart if doesn't exist
      if (!cart) {
        cart = await prisma.shoppingCart.create({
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

      // Get user's library to check for owned games
      const library = await prisma.library.findUnique({
        where: { userId },
        include: {
          games: {
            select: {
              gameId: true,
            },
          },
        },
      });

      // Get all owned game IDs
      const ownedGameIds = new Set(
        library?.games.map(lg => lg.gameId) || []
      );

      // Filter out owned games from cart items
      const itemsToDelete: string[] = [];
      let totalToSubtract = 0;
      const filteredItems = cart.items.filter(item => {
        if (ownedGameIds.has(item.gameId)) {
          itemsToDelete.push(item.id);
          totalToSubtract += Number(item.price);
          return false;
        }
        return true;
      });

      // Delete owned games from cart
      if (itemsToDelete.length > 0) {
        await prisma.cartItem.deleteMany({
          where: {
            id: {
              in: itemsToDelete,
            },
          },
        });

        // Update cart total
        const updatedCart = await prisma.shoppingCart.update({
          where: { id: cart.id },
          data: {
            totalAmount: {
              decrement: totalToSubtract,
            },
          },
        });

        // Update cart object for response
        cart.items = filteredItems;
        cart.totalAmount = updatedCart.totalAmount;
      }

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
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId } = addToCartSchema.parse(req.body);

      // Get or create cart
      let cart = await prisma.shoppingCart.findUnique({
        where: { userId },
      });

      if (!cart) {
        cart = await prisma.shoppingCart.create({
          data: {
            userId,
            totalAmount: 0,
          },
        });
      }

      // Check if game exists
      const game = await prisma.game.findUnique({
        where: { id: gameId },
      });

      if (!game) {
        res.status(404).json({ error: 'Game not found' });
        return;
      }

      // Check if already in cart
      const existingItem = await prisma.cartItem.findFirst({
        where: {
          cartId: cart.id,
          gameId,
        },
      });

      if (existingItem) {
        res.status(400).json({ error: 'Game already in cart' });
        return;
      }

      // Check if user already owns the game
      const library = await prisma.library.findUnique({
        where: { userId },
        include: {
          games: {
            where: { gameId },
          },
        },
      });

      if (library && library.games.length > 0) {
        res.status(400).json({ error: 'You already own this game' });
        return;
      }

      // Add to cart
      const price = game.discountPrice || game.price;
      
      const cartItem = await prisma.cartItem.create({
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

      // Update cart total
      await prisma.shoppingCart.update({
        where: { id: cart.id },
        data: {
          totalAmount: {
            increment: price,
          },
        },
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
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { itemId } = req.params;

      const cartItem = await prisma.cartItem.findUnique({
        where: { id: itemId },
        include: {
          cart: true,
        },
      });

      if (!cartItem) {
        res.status(404).json({ error: 'Cart item not found' });
        return;
      }

      if (cartItem.cart.userId !== userId) {
        res.status(403).json({ error: 'Not your cart' });
        return;
      }

      // Delete item
      await prisma.cartItem.delete({
        where: { id: itemId },
      });

      // Update cart total
      await prisma.shoppingCart.update({
        where: { id: cartItem.cartId },
        data: {
          totalAmount: {
            decrement: cartItem.price,
          },
        },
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
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

      const cart = await prisma.shoppingCart.findUnique({
        where: { userId },
      });

      if (!cart) {
        res.status(404).json({ error: 'Cart not found' });
        return;
      }

      // Delete all items
      await prisma.cartItem.deleteMany({
        where: { cartId: cart.id },
      });

      // Reset total
      await prisma.shoppingCart.update({
        where: { id: cart.id },
        data: { totalAmount: 0 },
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

export default router;