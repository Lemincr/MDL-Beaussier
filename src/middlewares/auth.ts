import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { UserRole } from '../models/User';
import Association from '../models/Association';
import Event from '../models/Event';
import { wantsJson } from '../utils/http';

function sendForbidden(req: Request, res: Response, message: string): void {
  if (wantsJson(req)) {
    res.status(403).json({ error: message });
    return;
  }
  res.status(403).render('backoffice/error', {
    title: 'Accès refusé',
    status: 403,
    message
  });
}

function sendNotFound(req: Request, res: Response, message: string): void {
  if (wantsJson(req)) {
    res.status(404).json({ error: message });
    return;
  }
  res.status(404).render('backoffice/error', {
    title: 'Ressource introuvable',
    status: 404,
    message
  });
}

/**
 * Vérifie que l'utilisateur est authentifié via la session.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.session || !req.session.userId) {
    if (wantsJson(req)) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    res.redirect('/login');
    return;
  }
  next();
}

/**
 * Vérifie que l'utilisateur connecté possède l'un des rôles autorisés.
 */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.session || !req.session.userId) {
      if (wantsJson(req)) {
        res.status(401).json({ error: 'Authentification requise.' });
        return;
      }
      res.redirect('/login');
      return;
    }

    if (!req.session.userRole || !roles.includes(req.session.userRole)) {
      sendForbidden(req, res, 'Accès refusé : vous ne disposez pas des droits nécessaires.');
      return;
    }

    next();
  };
}

/**
 * Vérifie les droits de modification sur une association :
 * - admin : accès complet
 * - manager : uniquement l'association dont il est responsable
 */
export async function canManageAssociation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.session || !req.session.userId) {
      if (wantsJson(req)) {
        res.status(401).json({ error: 'Authentification requise.' });
        return;
      }
      res.redirect('/login');
      return;
    }

    const role = req.session.userRole;
    if (role === 'admin') {
      next();
      return;
    }

    if (role !== 'manager') {
      sendForbidden(req, res, 'Accès refusé : droits insuffisants.');
      return;
    }

    const associationId = String(req.params.id || '');
    if (!mongoose.Types.ObjectId.isValid(associationId)) {
      sendNotFound(req, res, 'Association introuvable.');
      return;
    }

    const association = await Association.findById(associationId);
    if (!association) {
      sendNotFound(req, res, 'Association introuvable.');
      return;
    }

    if (!association.manager || association.manager.toString() !== req.session.userId) {
      sendForbidden(req, res, 'Accès refusé : vous ne pouvez gérer que votre propre association.');
      return;
    }

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Vérifie les droits de gestion sur un événement :
 * - admin : accès complet
 * - manager : uniquement les événements rattachés à son association
 */
export async function canManageEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.session || !req.session.userId) {
      if (wantsJson(req)) {
        res.status(401).json({ error: 'Authentification requise.' });
        return;
      }
      res.redirect('/login');
      return;
    }

    const role = req.session.userRole;
    if (role === 'admin') {
      next();
      return;
    }

    if (role !== 'manager') {
      sendForbidden(req, res, 'Accès refusé : droits insuffisants.');
      return;
    }

    const eventId = req.params.id ? String(req.params.id) : '';
    if (eventId) {
      if (!mongoose.Types.ObjectId.isValid(eventId)) {
        sendNotFound(req, res, 'Événement introuvable.');
        return;
      }

      const event = await Event.findById(eventId);
      if (!event) {
        sendNotFound(req, res, 'Événement introuvable.');
        return;
      }

      const currentAssociation = await Association.findById(event.association);
      if (!currentAssociation || currentAssociation.manager?.toString() !== req.session.userId) {
        sendForbidden(req, res, 'Accès refusé : cet événement n\'appartient pas à votre association.');
        return;
      }
    }

    // Lors d'une création ou d'un changement d'association, vérifier la cible
    if (req.body && req.body.association) {
      const targetAssociationId = String(req.body.association);
      if (!mongoose.Types.ObjectId.isValid(targetAssociationId)) {
        sendForbidden(req, res, 'Association cible invalide.');
        return;
      }
      const targetAssociation = await Association.findById(targetAssociationId);
      if (!targetAssociation || targetAssociation.manager?.toString() !== req.session.userId) {
        sendForbidden(req, res, 'Accès refusé : vous ne pouvez créer ou déplacer un événement que pour votre association.');
        return;
      }
    } else if (!eventId) {
      sendForbidden(req, res, 'Veuillez sélectionner votre association.');
      return;
    }

    next();
  } catch (err) {
    next(err);
  }
}
