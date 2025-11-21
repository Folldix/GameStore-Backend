// backend/src/routes/games.ts - V2 ВИПРАВЛЕНО

import { Router, Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, isAdmin, AuthRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// Validation schema для v2
const gameSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  price: z.number().positive(),
  genre: z.string().min(1), // Genre as string (not UUID)
  developer: z.string().min(1),
  publisher: z.string().min(1),
  releaseDate: z.string().datetime(),
  downloadSize: z.number().positive(),
  coverImage: z.string().url(),
  screenshots: z.array(z.string().url()).optional(),
  videoTrailer: z.string().url().optional(),
  ageRating: z.string(),
});

// GET /api/games - Get all games (public)
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { genre } = req.query;

    const games = await prisma.game.findMany({
      where: genre ? {genre: genre as string} : undefined,
      include: {
        systemRequirements: true, // v2: include systemRequirements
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
        systemRequirements: true, // v2: include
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

      const game = await prisma.game.create({
        data: {
          title: data.title,
          description: data.description,
          price: data.price,
          genre: data.genre, // v2: через foreign key
          developer: data.developer,
          publisher: data.publisher,
          releasedAt: new Date(data.releaseDate),
          downloadSize: BigInt(data.downloadSize),
          coverImage: data.coverImage,
          screenshots: data.screenshots || [],
          videoTrailer: data.videoTrailer,
          ageRating: data.ageRating,
        },
        include: {
          systemRequirements: true,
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

      const existingGame = await prisma.game.findUnique({
        where: { id },
      });

      if (!existingGame) {
        res.status(404).json({ error: 'Game not found' });
        return;
      }

      const updateData: any = {};
      if (data.title) updateData.title = data.title;
      if (data.description) updateData.description = data.description;
      if (data.price) updateData.price = data.price;
      if (data.genre) updateData.genre = data.genre;
      if (data.developer) updateData.developer = data.developer;
      if (data.publisher) updateData.publisher = data.publisher;
      if (data.releaseDate) {
        updateData.releasedAt = new Date(data.releaseDate);
      }
      if (data.downloadSize) {
        updateData.downloadSize = BigInt(data.downloadSize);
      }
      if (data.coverImage) updateData.coverImage = data.coverImage;
      if (data.screenshots) updateData.screenshots = data.screenshots;
      if (data.videoTrailer !== undefined) updateData.videoTrailer = data.videoTrailer;
      if (data.ageRating) updateData.ageRating = data.ageRating;

      const game = await prisma.game.update({
        where: { id },
        data: updateData,
        include: {
          systemRequirements: true,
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