// backend/src/routes/games.ts

import { Router, Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, isAdmin, AuthRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// Validation schema
const gameSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  description: z.string().min(1, 'Description is required'),
  price: z.number().positive('Price must be positive'),
  genreId: z.string().uuid('Invalid genre ID'),
  releaseDate: z.string().datetime('Invalid date format'),
  coverImageUrl: z.string().url('Invalid URL format'),
});

// GET /api/games - Get all games (public)
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { genre } = req.query;

    const games = await prisma.game.findMany({
      where: genre
        ? {
            genre: {
              name: genre as string,
            },
          }
        : undefined,
      include: {
        genre: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.json(games);
  } catch (error) {
    next(error);
  }
});

// GET /api/games/:id - Get single game (public)
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const game = await prisma.game.findUnique({
      where: { id },
      include: {
        genre: true,
      },
    });

    if (!game) {
      res.status(404).json({ error: 'Game not found' });
      return;
    }

    res.json(game);
  } catch (error) {
    next(error);
  }
});

// POST /api/games - Create game (admin only)
router.post(
  '/',
  authenticate,
  isAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = gameSchema.parse(req.body);

      // Verify genre exists
      const genreExists = await prisma.genre.findUnique({
        where: { id: data.genreId },
      });

      if (!genreExists) {
        res.status(400).json({ error: 'Genre not found' });
        return;
      }

      const game = await prisma.game.create({
        data: {
          ...data,
          releaseDate: new Date(data.releaseDate),
        },
        include: {
          genre: true,
        },
      });

      res.status(201).json(game);
    } catch (error) {
      next(error);
    }
  }
);

// PUT /api/games/:id - Update game (admin only)
router.put(
  '/:id',
  authenticate,
  isAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const data = gameSchema.partial().parse(req.body);

      // Check if game exists
      const existingGame = await prisma.game.findUnique({
        where: { id },
      });

      if (!existingGame) {
        res.status(404).json({ error: 'Game not found' });
        return;
      }

      // If genreId is provided, verify it exists
      if (data.genreId) {
        const genreExists = await prisma.genre.findUnique({
          where: { id: data.genreId },
        });

        if (!genreExists) {
          res.status(400).json({ error: 'Genre not found' });
          return;
        }
      }

      const game = await prisma.game.update({
        where: { id },
        data: data.releaseDate
          ? { ...data, releaseDate: new Date(data.releaseDate) }
          : data,
        include: {
          genre: true,
        },
      });

      res.json(game);
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/games/:id - Delete game (admin only)
router.delete(
  '/:id',
  authenticate,
  isAdmin,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      // Check if game exists
      const existingGame = await prisma.game.findUnique({
        where: { id },
      });

      if (!existingGame) {
        res.status(404).json({ error: 'Game not found' });
        return;
      }

      await prisma.game.delete({
        where: { id },
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

export default router;