// backend/src/routes/wishlist.ts - НОВИЙ МАРШРУТ

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

const addToWishlistSchema = z.object({
  gameId: z.string().uuid('Invalid game ID'),
});

// GET /api/wishlist - Get user's wishlist
router.get(
  '/',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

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

      // Get all wishlist items
      const allWishlistItems = await prisma.wishlistItem.findMany({
        where: { userId },
        include: {
          game: {
            include: {
              systemRequirements: true,
            },
          },
        },
        orderBy: {
          addedAt: 'desc',
        },
      });

      // Filter out owned games and collect IDs to delete
      const itemsToDelete: string[] = [];
      const filteredItems = allWishlistItems.filter(item => {
        if (ownedGameIds.has(item.gameId)) {
          itemsToDelete.push(item.id);
          return false;
        }
        return true;
      });

      // Delete owned games from wishlist
      if (itemsToDelete.length > 0) {
        await prisma.wishlistItem.deleteMany({
          where: {
            id: {
              in: itemsToDelete,
            },
          },
        });
      }

      res.json(filteredItems);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/wishlist - Add game to wishlist
router.post(
  '/',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId } = addToWishlistSchema.parse(req.body);

      // Check if game exists
      const game = await prisma.game.findUnique({
        where: { id: gameId },
      });

      if (!game) {
        res.status(404).json({ error: 'Game not found' });
        return;
      }

      // Check if already in wishlist
      const existing = await prisma.wishlistItem.findUnique({
        where: {
          userId_gameId: {
            userId,
            gameId,
          },
        },
      });

      if (existing) {
        res.status(400).json({ error: 'Game already in wishlist' });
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

      // Add to wishlist
      const wishlistItem = await prisma.wishlistItem.create({
        data: {
          userId,
          gameId,
        },
        include: {
          game: {
            include: {
              systemRequirements: true,
            },
          },
        },
      });

      res.status(201).json(wishlistItem);
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/wishlist/:gameId - Remove game from wishlist
router.delete(
  '/:gameId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId } = req.params;

      const wishlistItem = await prisma.wishlistItem.findUnique({
        where: {
          userId_gameId: {
            userId,
            gameId,
          },
        },
      });

      if (!wishlistItem) {
        res.status(404).json({ error: 'Game not in wishlist' });
        return;
      }

      await prisma.wishlistItem.delete({
        where: {
          userId_gameId: {
            userId,
            gameId,
          },
        },
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

export default router;