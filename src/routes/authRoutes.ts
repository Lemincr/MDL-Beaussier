import { Router } from 'express';
import { body } from 'express-validator';
import {
  showRegisterForm,
  showLoginForm,
  register,
  login,
  logout,
  showForgotPasswordForm,
  requestPasswordReset,
  showResetPasswordForm,
  resetPassword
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

const validateForgotPassword = [
  body('email').trim().isEmail().withMessage('Adresse email invalide.')
];

const validateResetPassword = [
  body('password')
    .isLength({ min: 6 })
    .withMessage('Le mot de passe doit contenir au moins 6 caractères.')
];

router.get('/register', showRegisterForm);
router.post('/register', validateRegister, register);

router.get('/login', showLoginForm);
router.post('/login', validateLogin, login);

router.post('/logout', logout);
router.get('/logout', logout);

router.get('/forgot-password', showForgotPasswordForm);
router.post('/forgot-password', validateForgotPassword, requestPasswordReset);

router.get('/reset-password/:token', showResetPasswordForm);
router.post('/reset-password/:token', validateResetPassword, resetPassword);

export default router;
