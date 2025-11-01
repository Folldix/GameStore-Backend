// backend/src/routes/reviews.ts - НОВИЙ МАРШРУТ

import { Router, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

const reviewSchema = z.object({
  gameId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().min(10, 'Comment must be at least 10 characters'),
});

// GET /api/reviews/game/:gameId - Get reviews for a game
router.get(
  '/game/:gameId',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { gameId } = req.params;

      const reviews = await prisma.review.findMany({
        where: { gameId },
        include: {
          user: {
            select: {
              id: true,
              username: true,
            },
          },
        },
        orderBy: {
          reviewDate: 'desc',
        },
      });

      res.json(reviews);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/reviews - Create a review
router.post(
  '/',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId, rating, comment } = reviewSchema.parse(req.body);

      // Check if game exists
      const game = await prisma.game.findUnique({
        where: { id: gameId },
      });

      if (!game) {
        res.status(404).json({ error: 'Game not found' });
        return;
      }

      // Check if user owns the game
      const library = await prisma.library.findUnique({
        where: { userId },
        include: {
          games: {
            where: { gameId },
          },
        },
      });

      const isVerifiedPurchase = library && library.games.length > 0;

      // Check if user already reviewed this game
      const existingReview = await prisma.review.findUnique({
        where: {
          userId_gameId: {
            userId,
            gameId,
          },
        },
      });

      if (existingReview) {
        res.status(400).json({ error: 'You already reviewed this game' });
        return;
      }

      // Create review
      const review = await prisma.review.create({
        data: {
          userId,
          gameId,
          rating,
          comment,
          isVerifiedPurchase: isVerifiedPurchase || false,
        },
        include: {
          user: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      });

      // Update game rating
      const allReviews = await prisma.review.findMany({
        where: { gameId },
      });

      const avgRating =
        allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;

      await prisma.game.update({
        where: { id: gameId },
        data: { rating: avgRating },
      });

      res.status(201).json(review);
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/reviews/:reviewId - Update review
router.patch(
  '/:reviewId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { reviewId } = req.params;
      const { rating, comment } = z
        .object({
          rating: z.number().int().min(1).max(5).optional(),
          comment: z.string().min(10).optional(),
        })
        .parse(req.body);

      const review = await prisma.review.findUnique({
        where: { id: reviewId },
      });

      if (!review) {
        res.status(404).json({ error: 'Review not found' });
        return;
      }

      if (review.userId !== userId) {
        res.status(403).json({ error: 'Not your review' });
        return;
      }

      const updated = await prisma.review.update({
        where: { id: reviewId },
        data: {
          ...(rating && { rating }),
          ...(comment && { comment }),
        },
        include: {
          user: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      });

      // Update game rating
      const allReviews = await prisma.review.findMany({
        where: { gameId: review.gameId },
      });

      const avgRating =
        allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;

      await prisma.game.update({
        where: { id: review.gameId },
        data: { rating: avgRating },
      });

      res.json(updated);
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/reviews/:reviewId - Delete review
router.delete(
  '/:reviewId',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { reviewId } = req.params;

      const review = await prisma.review.findUnique({
        where: { id: reviewId },
      });

      if (!review) {
        res.status(404).json({ error: 'Review not found' });
        return;
      }

      if (review.userId !== userId) {
        res.status(403).json({ error: 'Not your review' });
        return;
      }

      await prisma.review.delete({
        where: { id: reviewId },
      });

      // Update game rating
      const allReviews = await prisma.review.findMany({
        where: { gameId: review.gameId },
      });

      if (allReviews.length > 0) {
        const avgRating =
          allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;

        await prisma.game.update({
          where: { id: review.gameId },
          data: { rating: avgRating },
        });
      } else {
        await prisma.game.update({
          where: { id: review.gameId },
          data: { rating: 0 },
        });
      }

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/reviews/:reviewId/helpful - Mark review as helpful
router.post(
  '/:reviewId/helpful',
  authenticate,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { reviewId } = req.params;

      const review = await prisma.review.update({
        where: { id: reviewId },
        data: {
          helpfulCount: {
            increment: 1,
          },
        },
      });

      res.json(review);
    } catch (error) {
      next(error);
    }
  }
);

export default router;