// backend/src/routes/wishlist.ts - НОВИЙ МАРШРУТ

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, AuthRequest, authorizeRoles } from '../middleware/auth';
import { HttpError } from '../utils/httpError';

const router = Router();
const prisma = new PrismaClient();

const addToWishlistSchema = z.object({
  gameId: z.string().uuid('Invalid game ID'),
});

// GET /api/wishlist - Get user's wishlist
router.get(
  '/',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

      const wishlistItems = await prisma.$transaction(async tx => {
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

        const allItems = await tx.wishlistItem.findMany({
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

        const itemsToDelete: string[] = [];
        const filtered = allItems.filter(item => {
          if (ownedGameIds.has(item.gameId)) {
            itemsToDelete.push(item.id);
            return false;
          }
          return true;
        });

        if (itemsToDelete.length > 0) {
          await tx.wishlistItem.deleteMany({
            where: {
              id: {
                in: itemsToDelete,
              },
            },
          });
        }

        return filtered;
      });

      res.json(wishlistItems);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/wishlist - Add game to wishlist
router.post(
  '/',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId } = addToWishlistSchema.parse(req.body);

      const wishlistItem = await prisma.$transaction(async tx => {
        // Check if game exists
        const game = await tx.game.findUnique({
          where: { id: gameId },
        });

        if (!game) {
          throw new HttpError(404, 'Game not found');
        }

        // Check if already in wishlist
        const existing = await tx.wishlistItem.findUnique({
          where: {
            userId_gameId: {
              userId,
              gameId,
            },
          },
        });

        if (existing) {
          throw new HttpError(400, 'Game already in wishlist');
        }

        // Check if user already owns the game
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

        // Add to wishlist
        return await tx.wishlistItem.create({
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
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId } = req.params;

      await prisma.$transaction(async tx => {
        const wishlistItem = await tx.wishlistItem.findUnique({
          where: {
            userId_gameId: {
              userId,
              gameId,
            },
          },
        });

        if (!wishlistItem) {
          throw new HttpError(404, 'Game not in wishlist');
        }

        await tx.wishlistItem.delete({
          where: {
            userId_gameId: {
              userId,
              gameId,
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

export default router;