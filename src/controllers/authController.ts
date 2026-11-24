import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { validationResult } from 'express-validator';
import User from '../models/User';
import { escapeHtml, wantsJson } from '../utils/http';

function viewExists(relativeViewPath: string): boolean {
  return fs.existsSync(path.join(process.cwd(), 'src', 'views', `${relativeViewPath}.ejs`));
}

function renderAuthFallback(
  res: Response,
  mode: 'login' | 'register',
  error: string | null,
  formData: { name?: string; email?: string } = {}
): void {
  const title = mode === 'login' ? 'Connexion' : 'Inscription';
  const action = mode === 'login' ? '/login' : '/register';
  const errorHtml = error ? `<div class="alert alert-danger">${escapeHtml(error)}</div>` : '';
  const nameField =
    mode === 'register'
      ? `<div class="mb-3">
          <label class="form-label" for="name">Nom complet</label>
          <input class="form-control" id="name" name="name" type="text" required value="${escapeHtml(formData.name || '')}">
        </div>`
      : '';

  res.send(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} - MDL Beaussier</title>
  <link rel="stylesheet" href="/bootstrap/css/bootstrap.min.css">
</head>
<body class="bg-light">
  <div class="container py-5" style="max-width: 460px;">
    <div class="card shadow-sm">
      <div class="card-body p-4">
        <h1 class="h4 mb-3">${title} — MDL Beaussier</h1>
        ${errorHtml}
        <form method="POST" action="${action}">
          ${nameField}
          <div class="mb-3">
            <label class="form-label" for="email">Email</label>
            <input class="form-control" id="email" name="email" type="email" required value="${escapeHtml(formData.email || '')}">
          </div>
          <div class="mb-3">
            <label class="form-label" for="password">Mot de passe</label>
            <input class="form-control" id="password" name="password" type="password" required>
          </div>
          <button class="btn btn-primary w-100" type="submit">${title}</button>
        </form>
        <div class="mt-3 text-center">
          ${mode === 'login' ? '<a href="/register">Créer un compte</a>' : '<a href="/login">Déjà inscrit ? Se connecter</a>'}
        </div>
      </div>
    </div>
  </div>
</body>
</html>`);
}

function sendAuthError(
  req: Request,
  res: Response,
  status: number,
  mode: 'login' | 'register',
  message: string,
  formData: { name?: string; email?: string } = {}
): void {
  if (wantsJson(req)) {
    res.status(status).json({ error: message });
    return;
  }
  res.status(status);
  if (viewExists(`auth/${mode}`)) {
    res.render(`auth/${mode}`, { error: message, formData });
    return;
  }
  renderAuthFallback(res, mode, message, formData);
}

/**
 * Affichage du formulaire d'inscription
 * Route : GET /register
 */
export function showRegisterForm(req: Request, res: Response): void {
  if (req.session.userId) {
    res.redirect(req.session.userRole === 'admin' || req.session.userRole === 'manager' ? '/backoffice' : '/');
    return;
  }
  if (viewExists('auth/register')) {
    res.render('auth/register', { error: null, formData: {} });
    return;
  }
  renderAuthFallback(res, 'register', null);
}

/**
 * Affichage du formulaire de connexion
 * Route : GET /login
 */
export function showLoginForm(req: Request, res: Response): void {
  if (req.session.userId) {
    res.redirect(req.session.userRole === 'admin' || req.session.userRole === 'manager' ? '/backoffice' : '/');
    return;
  }
  if (viewExists('auth/login')) {
    res.render('auth/login', { error: null, formData: {} });
    return;
  }
  renderAuthFallback(res, 'login', null);
}

/**
 * Traitement de l'inscription
 * Route : POST /register
 */
export async function register(req: Request, res: Response): Promise<void> {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const firstMsg = errors.array()[0]?.msg || 'Données invalides.';
      if (wantsJson(req)) {
        res.status(400).json({ error: firstMsg, errors: errors.array() });
        return;
      }
      sendAuthError(req, res, 400, 'register', firstMsg, {
        name: req.body?.name,
        email: req.body?.email
      });
      return;
    }

    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      sendAuthError(req, res, 400, 'register', 'Tous les champs (nom, email, mot de passe) sont obligatoires.', {
        name,
        email
      });
      return;
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      sendAuthError(req, res, 400, 'register', 'Cet email est déjà associé à un compte.', {
        name,
        email
      });
      return;
    }

    const hashedPassword = await bcrypt.hash(String(password), 10);

    const newUser = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: 'student'
    });

    req.session.userId = newUser._id.toString();
    req.session.userName = newUser.name;
    req.session.userEmail = newUser.email;
    req.session.userRole = newUser.role;

    req.session.save((saveErr) => {
      if (saveErr) {
        console.error('Erreur sauvegarde session :', saveErr);
        sendAuthError(req, res, 500, 'register', 'Erreur lors de la création de la session.');
        return;
      }

      if (wantsJson(req)) {
        res.status(201).json({
          message: 'Inscription réussie',
          user: {
            id: newUser._id,
            name: newUser.name,
            email: newUser.email,
            role: newUser.role
          }
        });
        return;
      }

      res.redirect('/');
    });
  } catch (err) {
    console.error("Erreur lors de l'inscription :", err);
    sendAuthError(req, res, 500, 'register', 'Erreur interne du serveur lors de l\'inscription.', {
      name: req.body?.name,
      email: req.body?.email
    });
  }
}

/**
 * Traitement de la connexion
 * Route : POST /login
 */
export async function login(req: Request, res: Response): Promise<void> {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const firstMsg = errors.array()[0]?.msg || 'Identifiants invalides.';
      if (wantsJson(req)) {
        res.status(400).json({ error: firstMsg, errors: errors.array() });
        return;
      }
      sendAuthError(req, res, 400, 'login', firstMsg, { email: req.body?.email });
      return;
    }

    const { email, password } = req.body;
    if (!email || !password) {
      sendAuthError(req, res, 400, 'login', 'Email et mot de passe obligatoires.', { email });
      return;
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      sendAuthError(req, res, 401, 'login', 'Email ou mot de passe incorrect.', { email });
      return;
    }

    const isPasswordValid = await user.comparePassword(String(password));
    if (!isPasswordValid) {
      sendAuthError(req, res, 401, 'login', 'Email ou mot de passe incorrect.', { email });
      return;
    }

    req.session.userId = user._id.toString();
    req.session.userName = user.name;
    req.session.userEmail = user.email;
    req.session.userRole = user.role;

    req.session.save((saveErr) => {
      if (saveErr) {
        console.error('Erreur sauvegarde session :', saveErr);
        sendAuthError(req, res, 500, 'login', 'Erreur lors de la création de la session.');
        return;
      }

      if (wantsJson(req)) {
        res.status(200).json({
          message: 'Connexion réussie',
          user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role
          }
        });
        return;
      }

      if (user.role === 'admin' || user.role === 'manager') {
        res.redirect('/backoffice');
        return;
      }
      res.redirect('/');
    });
  } catch (err) {
    console.error('Erreur lors de la connexion :', err);
    sendAuthError(req, res, 500, 'login', 'Erreur interne du serveur lors de la connexion.', {
      email: req.body?.email
    });
  }
}

/**
 * Traitement de la déconnexion
 * Route : POST /logout ou GET /logout
 */
export function logout(req: Request, res: Response): void {
  req.session.destroy((err) => {
    if (err) {
      console.error('Erreur lors de la déconnexion :', err);
      if (wantsJson(req)) {
        res.status(500).json({ error: 'Erreur lors de la déconnexion.' });
        return;
      }
      res.redirect('/');
      return;
    }

    res.clearCookie('connect.sid');

    if (wantsJson(req)) {
      res.status(200).json({ message: 'Déconnexion réussie' });
      return;
    }

    res.redirect('/login');
  });
}
