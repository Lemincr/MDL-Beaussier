import { Router, Request, Response, NextFunction } from 'express';
import { body, validationResult } from 'express-validator';
import { requireRole } from '../middlewares/auth';
import {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser
} from '../controllers/userController';

const router = Router();

const validateUser = [
  body('name').trim().notEmpty().withMessage('Le nom est requis'),
  body('email').trim().isEmail().withMessage('Email invalide'),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Le mot de passe doit contenir au moins 6 caractères'),
  (req: Request, res: Response, next: NextFunction): void => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ errors: errors.array() });
      return;
    }
    next();
  }
];

router.get('/users', requireRole('admin'), listUsers);
router.get('/users/:id', requireRole('admin'), getUserById);
router.post('/users', requireRole('admin'), validateUser, createUser);
router.put('/users/:id', requireRole('admin'), updateUser);
router.delete('/users/:id', requireRole('admin'), deleteUser);

export default router;
