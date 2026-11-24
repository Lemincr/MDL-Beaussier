import { Router } from 'express';
import { body } from 'express-validator';
import {
  showRegisterForm,
  showLoginForm,
  register,
  login,
  logout
} from '../controllers/authController';

const router = Router();

const validateRegister = [
  body('name').trim().notEmpty().withMessage('Le nom est obligatoire.'),
  body('email').trim().isEmail().withMessage('Adresse email invalide.'),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Le mot de passe doit contenir au moins 6 caractères.')
];

const validateLogin = [
  body('email').trim().isEmail().withMessage('Adresse email invalide.'),
  body('password').notEmpty().withMessage('Le mot de passe est obligatoire.')
];

router.get('/register', showRegisterForm);
router.post('/register', validateRegister, register);

router.get('/login', showLoginForm);
router.post('/login', validateLogin, login);

router.post('/logout', logout);
router.get('/logout', logout);

export default router;
