// backend/src/routes/reviews.ts - НОВИЙ МАРШРУТ

import { Router, Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { authenticate, AuthRequest, authorizeRoles } from '../middleware/auth';
import { verifyToken } from '../utils/auth';
import { HttpError } from '../utils/httpError';

const router = Router();
const prisma = new PrismaClient();

const reviewSchema = z.object({
  gameId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().min(10, 'Comment must be at least 10 characters'),
});

// Optional auth helper
const optionalAuth = (req: Request): { userId: string | null } => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return { userId: null };
    
    const token = authHeader.split(' ')[1];
    if (!token) return { userId: null };
    
    const decoded = verifyToken(token);
    return { userId: decoded.userId };
  } catch {
    return { userId: null };
  }
};

// GET /api/reviews/game/:gameId - Get reviews for a game
router.get(
  '/game/:gameId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { gameId } = req.params;
      const { userId } = optionalAuth(req);

      const reviews = await prisma.review.findMany({
        where: { gameId },
        include: {
          user: {
            select: {
              id: true,
              username: true,
            },
          },
          helpfulVotes: userId
            ? {
                where: { userId },
                select: {
                  id: true,
                },
              }
            : undefined,
        },
        orderBy: {
          reviewDate: 'desc',
        },
      });

      // Add isLiked flag for each review
      const reviewsWithLiked = reviews.map((review) => {
        const { helpfulVotes, ...reviewData } = review;
        return {
          ...reviewData,
          isLiked: userId ? (helpfulVotes && helpfulVotes.length > 0) : false,
        };
      });

      res.json(reviewsWithLiked);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/reviews - Create a review
router.post(
  '/',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { gameId, rating, comment } = reviewSchema.parse(req.body);

      const review = await prisma.$transaction(async tx => {
        const game = await tx.game.findUnique({
          where: { id: gameId },
        });

        if (!game) {
          throw new HttpError(404, 'Game not found');
        }

        const library = await tx.library.findUnique({
          where: { userId },
          include: {
            games: {
              where: { gameId },
            },
          },
        });

        const isVerifiedPurchase = library && library.games.length > 0;

        const existingReview = await tx.review.findUnique({
          where: {
            userId_gameId: {
              userId,
              gameId,
            },
          },
        });

        if (existingReview) {
          throw new HttpError(400, 'You already reviewed this game');
        }
        const createdReview = await tx.review.create({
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

        const aggregate = await tx.review.aggregate({
          where: { gameId },
          _avg: { rating: true },
        });

        await tx.game.update({
          where: { id: gameId },
          data: { rating: aggregate._avg.rating ?? 0 },
        });

        return createdReview;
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
  authorizeRoles('CUSTOMER', 'ADMIN'),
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
        throw new HttpError(404, 'Review not found');
      }

      if (review.userId !== userId) {
        throw new HttpError(403, 'Not your review');
      }

      const updated = await prisma.$transaction(async tx => {
        const updatedReview = await tx.review.update({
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

        const aggregate = await tx.review.aggregate({
          where: { gameId: review.gameId },
          _avg: { rating: true },
        });

        await tx.game.update({
          where: { id: review.gameId },
          data: { rating: aggregate._avg.rating ?? 0 },
        });

        return updatedReview;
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
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.userId;
      const { reviewId } = req.params;

      const review = await prisma.review.findUnique({
        where: { id: reviewId },
      });

      if (!review) {
        throw new HttpError(404, 'Review not found');
      }

      if (review.userId !== userId) {
        throw new HttpError(403, 'Not your review');
      }

      await prisma.$transaction(async tx => {
        await tx.review.delete({
          where: { id: reviewId },
        });

        const aggregate = await tx.review.aggregate({
          where: { gameId: review.gameId },
          _avg: { rating: true },
        });

        await tx.game.update({
          where: { id: review.gameId },
          data: { rating: aggregate._avg.rating ?? 0 },
        });
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/reviews/:reviewId/helpful - Toggle helpful vote (like/unlike)
router.post(
  '/:reviewId/helpful',
  authenticate,
  authorizeRoles('CUSTOMER', 'ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { reviewId } = req.params;
      const userId = req.user!.userId;

      const reviewExists = await prisma.review.findUnique({
        where: { id: reviewId },
      });

      if (!reviewExists) {
        throw new HttpError(404, 'Review not found');
      }

      const response = await prisma.$transaction(async tx => {
        const existingVote = await tx.reviewHelpfulVote.findUnique({
          where: {
            userId_reviewId: {
              userId,
              reviewId,
            },
          },
        });

        if (existingVote) {
          await tx.reviewHelpfulVote.delete({
            where: {
              userId_reviewId: {
                userId,
                reviewId,
              },
            },
          });

          const review = await tx.review.update({
            where: { id: reviewId },
            data: {
              helpfulCount: {
                decrement: 1,
              },
            },
            include: {
              helpfulVotes: {
                where: { userId },
              },
            },
          });

          return {
            ...review,
            isLiked: false,
          };
        } else {
          await tx.reviewHelpfulVote.create({
            data: {
              userId,
              reviewId,
            },
          });

          const review = await tx.review.update({
            where: { id: reviewId },
            data: {
              helpfulCount: {
                increment: 1,
              },
            },
            include: {
              helpfulVotes: {
                where: { userId },
              },
            },
          });

          return {
            ...review,
            isLiked: true,
          };
        }
      });

      res.json(response);
    } catch (error) {
      next(error);
    }
  }
);

export default router;