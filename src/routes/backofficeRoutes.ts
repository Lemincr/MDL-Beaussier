import { Router } from 'express';
import { body } from 'express-validator';
import {
  requireAuth,
  requireRole,
  canManageAssociation,
  canManageEvent
} from '../middlewares/auth';
import {
  showDashboard,
  listBackofficeAssociations,
  showCreateAssociationForm,
  createBackofficeAssociation,
  showEditAssociationForm,
  updateBackofficeAssociation,
  toggleAssociationStatus,
  listBackofficeEvents,
  showCreateEventForm,
  createBackofficeEvent,
  showEditEventForm,
  updateBackofficeEvent,
  deleteBackofficeEvent,
  toggleEventPublish,
  listEventParticipants
} from '../controllers/backofficeController';

const router = Router();

const validateAssociationForm = [
  body('name').trim().notEmpty().withMessage("Le nom de l'association est requis."),
  body('description').trim().notEmpty().withMessage('La description est requise.'),
  body('contact').trim().notEmpty().withMessage('Le contact est requis.')
];

const validateEventForm = [
  body('title').trim().notEmpty().withMessage("Le titre de l'événement est requis."),
  body('description').trim().notEmpty().withMessage('La description est requise.'),
  body('date').isISO8601().withMessage('La date est invalide.'),
  body('location').trim().notEmpty().withMessage('Le lieu est requis.'),
  body('capacity').isInt({ min: 1 }).withMessage("La capacité doit être d'au moins 1 place."),
  body('category').trim().notEmpty().withMessage('La catégorie est requise.'),
  body('association').notEmpty().withMessage("L'association organisatrice est requise.")
];

// Protection globale de tout le back-office
router.use(requireAuth, requireRole('admin', 'manager'));

// Tableau de bord
router.get('/', showDashboard);

// Gestion des associations
router.get('/associations', listBackofficeAssociations);
router.get('/associations/new', requireRole('admin'), showCreateAssociationForm);
router.post('/associations', requireRole('admin'), validateAssociationForm, createBackofficeAssociation);
router.get('/associations/:id/edit', canManageAssociation, showEditAssociationForm);
router.post('/associations/:id', canManageAssociation, validateAssociationForm, updateBackofficeAssociation);
router.put('/associations/:id', canManageAssociation, validateAssociationForm, updateBackofficeAssociation);
router.post('/associations/:id/toggle-status', requireRole('admin'), toggleAssociationStatus);

// Gestion des événements
router.get('/events', listBackofficeEvents);
router.get('/events/new', showCreateEventForm);
router.post('/events', canManageEvent, validateEventForm, createBackofficeEvent);
router.get('/events/:id/edit', canManageEvent, showEditEventForm);
router.post('/events/:id', canManageEvent, validateEventForm, updateBackofficeEvent);
router.put('/events/:id', canManageEvent, validateEventForm, updateBackofficeEvent);
router.post('/events/:id/delete', canManageEvent, deleteBackofficeEvent);
router.delete('/events/:id', canManageEvent, deleteBackofficeEvent);
router.post('/events/:id/toggle-publish', canManageEvent, toggleEventPublish);

// Liste des étudiants inscrits à un événement
router.get('/events/:id/participants', canManageEvent, listEventParticipants);

export default router;
