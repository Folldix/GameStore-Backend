// backend/src/routes/library.ts - НОВИЙ МАРШРУТ

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticate, AuthRequest, authorizeRoles } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// GET /api/library - Get user's library
router.get(
  '/',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

      const library = await prisma.$transaction(async tx => {
        let userLibrary = await tx.library.findUnique({
          where: { userId },
          include: {
            games: {
              include: {
                game: {
                  include: {
                    systemRequirements: true,
                  },
                },
              },
              orderBy: {
                purchasedAt: 'desc',
              },
            },
          },
        });

        // Create library if doesn't exist
        if (!userLibrary) {
          userLibrary = await tx.library.create({
            data: { userId },
            include: {
              games: {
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

        // Sync library with completed orders - add games from orders that aren't in library
        const allOrders = await tx.order.findMany({
          where: {
            userId,
          },
          include: {
            items: {
              include: {
                game: true,
              },
            },
          },
        });

        // Get all game IDs already in library
        const libraryGameIds = new Set(userLibrary.games.map(lg => lg.gameId));

        // Add games from orders that aren't in library
        // Process all orders with COMPLETED status
        const gamesToAdd = [];
        for (const order of allOrders) {
          // Only process COMPLETED orders
          if (order.orderStatus === 'COMPLETED') {
            for (const orderItem of order.items) {
              if (!libraryGameIds.has(orderItem.gameId)) {
                gamesToAdd.push({
                  libraryId: userLibrary.id,
                  gameId: orderItem.gameId,
                  purchasedAt: order.orderedAt,
                });
                libraryGameIds.add(orderItem.gameId);
              }
            }
          }
        }

        // Add all games in batch
        if (gamesToAdd.length > 0) {
          await tx.libraryGame.createMany({
            data: gamesToAdd,
            skipDuplicates: true,
          });
        }

        // Reload library with all games
        return await tx.library.findUnique({
          where: { userId },
          include: {
            games: {
              include: {
                game: {
                  include: {
                    systemRequirements: true,
                  },
                },
              },
              orderBy: {
                purchasedAt: 'desc',
              },
            },
          },
        });
      });

      res.json(library);
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/library/games/:gameId/install - Toggle install status
router.patch(
  '/games/:gameId/install',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId } = req.params;

      const library = await prisma.library.findUnique({
        where: { userId },
      });

      if (!library) {
        res.status(404).json({ error: 'Library not found' });
        return;
      }

      const libraryGame = await prisma.libraryGame.findFirst({
        where: {
          libraryId: library.id,
          gameId,
        },
      });

      if (!libraryGame) {
        res.status(404).json({ error: 'Game not in library' });
        return;
      }

      const updated = await prisma.libraryGame.update({
        where: { id: libraryGame.id },
        data: {
          isInstalled: !libraryGame.isInstalled,
        },
        include: {
          game: true,
        },
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/library/games/:gameId/play - Update play time
router.patch(
  '/games/:gameId/play',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId } = req.params;
      const { playTime } = req.body; // minutes to add

      const library = await prisma.library.findUnique({
        where: { userId },
      });

      if (!library) {
        res.status(404).json({ error: 'Library not found' });
        return;
      }

      const libraryGame = await prisma.libraryGame.findFirst({
        where: {
          libraryId: library.id,
          gameId,
        },
      });

      if (!libraryGame) {
        res.status(404).json({ error: 'Game not in library' });
        return;
      }

      const updated = await prisma.libraryGame.update({
        where: { id: libraryGame.id },
        data: {
          playTime: {
            increment: playTime || 0,
          },
          lastPlayedAt: new Date(),
        },
        include: {
          game: true,
        },
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

export default router;