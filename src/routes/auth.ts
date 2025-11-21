// backend/src/routes/auth.ts - V2 ВИПРАВЛЕНО

import { Router, Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { hashPassword, comparePassword, generateToken } from '../utils/auth';
import { authenticate, AuthRequest, authorizeRoles } from '../middleware/auth';
import { HttpError } from '../utils/httpError';

const router = Router();
const prisma = new PrismaClient();

const registerSchema = z.object({
  username: z.string().min(3, 'Username must be at least 3 characters'),
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

const updateRoleSchema = z.object({
  role: z.enum(['CUSTOMER', 'ADMIN']),
});

const updateUserSchema = z.object({
  username: z.string().min(3).optional(),
  balance: z.number().optional(),
  customerLevel: z.enum(['NONE', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND']).optional(),
  loyaltyPoints: z.number().int().optional(),
  accountStatus: z.enum(['ACTIVE', 'SUSPENDED', 'BANNED', 'INACTIVE']).optional(),
});

const banUserSchema = z.object({
  email: z.string().email(),
});

// POST /api/auth/register
router.post('/register', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username, email, password } = registerSchema.parse(req.body);

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email },
          { username },
        ],
      },
    });

    if (existingUser) {
      if (existingUser.email === email) {
        res.status(400).json({ error: 'Email already registered' });
        return;
      }
      if (existingUser.username === username) {
        res.status(400).json({ error: 'Username already taken' });
        return;
      }
    }

    const passwordHash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        username,
        email,
        passwordHash,
        userType: 'CUSTOMER', // v2: використовуємо userType
      },
    });

    const token = generateToken(user.id, user.userType);

    res.status(201).json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.userType, // Для сумісності з frontend (який очікує role)
        balance: user.balance,
        createdAt: user.createdAt.toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const isValidPassword = await comparePassword(password, user.passwordHash);

    if (!isValidPassword) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const token = generateToken(user.id, user.userType);

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.userType, // Для сумісності з frontend
        balance: user.balance,
        createdAt: user.createdAt.toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/auth/me - Get current user profile
router.get('/me', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.userId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.userType, // Для сумісності з frontend
      balance: user.balance,
      createdAt: user.createdAt.toISOString(),
      userType: user.userType,
      customerLevel: user.customerLevel,
      loyaltyPoints: user.loyaltyPoints,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/auth/users - Admin view of users (with search)
router.get(
  '/users',
  authenticate,
  authorizeRoles('ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { search } = req.query;
      
      const where = search
        ? {
            OR: [
              { email: { contains: search as string, mode: 'insensitive' as const } },
              { username: { contains: search as string, mode: 'insensitive' as const } },
            ],
          }
        : {};

      const users = await prisma.user.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        select: {
          id: true,
          username: true,
          email: true,
          userType: true,
          accountStatus: true,
          createdAt: true,
          balance: true,
          customerLevel: true,
          loyaltyPoints: true,
          adminLevel: true,
          permissions: true,
        },
      });

      res.json(users);
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/auth/users/:id/role - Update user role
router.patch(
  '/users/:id/role',
  authenticate,
  authorizeRoles('ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { role } = updateRoleSchema.parse(req.body);

      const user = await prisma.user.findUnique({
        where: { id },
      });

      if (!user) {
        throw new HttpError(404, 'User not found');
      }

      const updatedUser = await prisma.user.update({
        where: { id },
        data: {
          userType: role,
          adminLevel: role === 'ADMIN' ? user.adminLevel ?? 1 : null,
          permissions:
            role === 'ADMIN'
              ? user.permissions.length > 0
                ? user.permissions
                : ['MANAGE_USERS', 'MANAGE_GAMES']
              : [],
          customerLevel: role === 'CUSTOMER' ? user.customerLevel ?? 'NONE' : null,
        },
      });

      res.json({
        id: updatedUser.id,
        username: updatedUser.username,
        email: updatedUser.email,
        role: updatedUser.userType,
        balance: updatedUser.balance,
        createdAt: updatedUser.createdAt.toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/auth/users/:id - Update user information (admin only, except email/password)
router.patch(
  '/users/:id',
  authenticate,
  authorizeRoles('ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const data = updateUserSchema.parse(req.body);

      const user = await prisma.user.findUnique({
        where: { id },
      });

      if (!user) {
        throw new HttpError(404, 'User not found');
      }

      const updatedUser = await prisma.user.update({
        where: { id },
        data,
        select: {
          id: true,
          username: true,
          email: true,
          userType: true,
          accountStatus: true,
          createdAt: true,
          balance: true,
          customerLevel: true,
          loyaltyPoints: true,
          adminLevel: true,
          permissions: true,
        },
      });

      res.json(updatedUser);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/auth/users/ban - Ban user by email
router.post(
  '/users/ban',
  authenticate,
  authorizeRoles('ADMIN'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { email } = banUserSchema.parse(req.body);

      const user = await prisma.user.findUnique({
        where: { email },
      });

      if (!user) {
        throw new HttpError(404, 'User not found');
      }

      const updatedUser = await prisma.user.update({
        where: { email },
        data: {
          accountStatus: 'BANNED',
        },
        select: {
          id: true,
          username: true,
          email: true,
          userType: true,
          accountStatus: true,
          createdAt: true,
          balance: true,
          customerLevel: true,
          loyaltyPoints: true,
          adminLevel: true,
          permissions: true,
        },
      });

      res.json(updatedUser);
    } catch (error) {
      next(error);
    }
  }
);

export default router;