// backend/src/routes/library.ts - НОВИЙ МАРШРУТ

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticate, AuthRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// GET /api/library - Get user's library
router.get(
  '/',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;

      let library = await prisma.library.findUnique({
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
              purchaseDate: 'desc',
            },
          },
        },
      });

      // Create library if doesn't exist
      if (!library) {
        library = await prisma.library.create({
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
          lastPlayedDate: new Date(),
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