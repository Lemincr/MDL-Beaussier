import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { validationResult } from 'express-validator';
import Association from '../models/Association';
import Event from '../models/Event';
import Registration from '../models/Registration';
import User from '../models/User';
import { wantsJson } from '../utils/http';

async function getManagedAssociationIds(userId: string): Promise<mongoose.Types.ObjectId[]> {
  const associations = await Association.find({ manager: userId }).select('_id');
  return associations.map((a) => a._id as mongoose.Types.ObjectId);
}

async function getAccessibleAssociations(req: Request) {
  if (req.session.userRole === 'admin') {
    return Association.find().populate('manager', 'name email role').sort({ name: 1 });
  }
  return Association.find({ manager: req.session.userId })
    .populate('manager', 'name email role')
    .sort({ name: 1 });
}

function parsePublishedFlag(value: unknown): boolean {
  return value === true || value === 'true' || value === 'on' || value === '1';
}

function renderNotFound(req: Request, res: Response, message: string): void {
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
 * GET /backoffice
 * Tableau de bord du back-office
 */
export async function showDashboard(req: Request, res: Response): Promise<void> {
  try {
    const isAdmin = req.session.userRole === 'admin';
    let associationFilter: Record<string, unknown> = {};
    let eventFilter: Record<string, unknown> = {};

    if (!isAdmin) {
      const managedIds = await getManagedAssociationIds(req.session.userId!);
      associationFilter = { _id: { $in: managedIds } };
      eventFilter = { association: { $in: managedIds } };
    }

    const [totalAssociations, activeAssociations, events] = await Promise.all([
      Association.countDocuments(associationFilter),
      Association.countDocuments({ ...associationFilter, status: 'active' }),
      Event.find(eventFilter).select('_id published')
    ]);

    const eventIds = events.map((e) => e._id);
    const totalEvents = events.length;
    const publishedEvents = events.filter((e) => e.published).length;
    const totalRegistrations =
      eventIds.length > 0
        ? await Registration.countDocuments({ event: { $in: eventIds }, status: 'confirmed' })
        : 0;

    const stats = {
      totalAssociations,
      activeAssociations,
      totalEvents,
      publishedEvents,
      totalRegistrations
    };

    if (wantsJson(req)) {
      res.status(200).json({ stats });
      return;
    }

    res.render('backoffice/dashboard', { stats });
  } catch (err) {
    console.error('Erreur tableau de bord back-office :', err);
    if (wantsJson(req)) {
      res.status(500).json({ error: 'Erreur lors du chargement du tableau de bord.' });
      return;
    }
    res.status(500).render('backoffice/error', {
      title: 'Erreur serveur',
      status: 500,
      message: 'Erreur lors du chargement du tableau de bord.'
    });
  }
}

/* ==================== GESTION DES ASSOCIATIONS ==================== */

/**
 * GET /backoffice/associations
 */
export async function listBackofficeAssociations(req: Request, res: Response): Promise<void> {
  try {
    const associations = await getAccessibleAssociations(req);
    if (wantsJson(req)) {
      res.status(200).json(associations);
      return;
    }
    res.render('backoffice/associations/index', { associations });
  } catch (err) {
    console.error('Erreur liste associations :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

/**
 * GET /backoffice/associations/new (admin uniquement)
 */
export async function showCreateAssociationForm(req: Request, res: Response): Promise<void> {
  try {
    const managers = await User.find({ role: { $in: ['manager', 'admin'] } })
      .select('name email role')
      .sort({ name: 1 });
    res.render('backoffice/associations/form', {
      association: null,
      managers,
      isEdit: false,
      error: null
    });
  } catch (err) {
    console.error('Erreur formulaire création association :', err);
    res.status(500).render('backoffice/error', {
      title: 'Erreur serveur',
      status: 500,
      message: 'Impossible de charger le formulaire.'
    });
  }
}

/**
 * POST /backoffice/associations (admin uniquement)
 */
export async function createBackofficeAssociation(req: Request, res: Response): Promise<void> {
  const managers = await User.find({ role: { $in: ['manager', 'admin'] } })
    .select('name email role')
    .sort({ name: 1 });

  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const msg = errors.array()[0]?.msg || 'Données invalides.';
      if (wantsJson(req)) {
        res.status(400).json({ error: msg, errors: errors.array() });
        return;
      }
      res.status(400).render('backoffice/associations/form', {
        association: req.body,
        managers,
        isEdit: false,
        error: msg
      });
      return;
    }

    const { name, description, contact, logo, status, manager } = req.body;
    const associationData: Record<string, unknown> = {
      name: String(name).trim(),
      description: String(description).trim(),
      contact: String(contact).trim(),
      logo: logo ? String(logo).trim() : '',
      status: status === 'inactive' ? 'inactive' : 'active'
    };

    if (manager && mongoose.Types.ObjectId.isValid(String(manager))) {
      associationData.manager = String(manager);
    }

    const association = await Association.create(associationData);

    if (wantsJson(req)) {
      res.status(201).json(association);
      return;
    }
    res.redirect('/backoffice/associations');
  } catch (err: any) {
    const message =
      err?.code === 11000 ? 'Une association avec ce nom existe déjà.' : err?.message || 'Erreur lors de la création.';
    if (wantsJson(req)) {
      res.status(400).json({ error: message });
      return;
    }
    res.status(400).render('backoffice/associations/form', {
      association: req.body,
      managers,
      isEdit: false,
      error: message
    });
  }
}

/**
 * GET /backoffice/associations/:id/edit
 */
export async function showEditAssociationForm(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderNotFound(req, res, 'Association introuvable.');
      return;
    }

    const [association, managers] = await Promise.all([
      Association.findById(id),
      User.find({ role: { $in: ['manager', 'admin'] } }).select('name email role').sort({ name: 1 })
    ]);

    if (!association) {
      renderNotFound(req, res, 'Association introuvable.');
      return;
    }

    res.render('backoffice/associations/form', {
      association,
      managers,
      isEdit: true,
      error: null
    });
  } catch (err) {
    console.error('Erreur formulaire édition association :', err);
    res.status(500).render('backoffice/error', {
      title: 'Erreur serveur',
      status: 500,
      message: 'Impossible de charger le formulaire.'
    });
  }
}

/**
 * POST /backoffice/associations/:id (ou PUT)
 */
export async function updateBackofficeAssociation(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id);
  const managers = await User.find({ role: { $in: ['manager', 'admin'] } })
    .select('name email role')
    .sort({ name: 1 });

  try {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderNotFound(req, res, 'Association introuvable.');
      return;
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const msg = errors.array()[0]?.msg || 'Données invalides.';
      if (wantsJson(req)) {
        res.status(400).json({ error: msg, errors: errors.array() });
        return;
      }
      res.status(400).render('backoffice/associations/form', {
        association: { _id: id, ...req.body },
        managers,
        isEdit: true,
        error: msg
      });
      return;
    }

    const { name, description, contact, logo, status, manager } = req.body;
    const updateData: Record<string, unknown> = {
      name: String(name).trim(),
      description: String(description).trim(),
      contact: String(contact).trim(),
      logo: logo ? String(logo).trim() : ''
    };

    // Seul un admin peut changer le statut ou réassigner le responsable
    if (req.session.userRole === 'admin') {
      if (status === 'active' || status === 'inactive') {
        updateData.status = status;
      }
      if (manager === '') {
        updateData.manager = null;
      } else if (manager && mongoose.Types.ObjectId.isValid(String(manager))) {
        updateData.manager = String(manager);
      }
    }

    const updated = await Association.findByIdAndUpdate(id, updateData, {
      returnDocument: 'after',
      runValidators: true
    }).populate('manager', 'name email role');

    if (!updated) {
      renderNotFound(req, res, 'Association introuvable.');
      return;
    }

    if (wantsJson(req)) {
      res.status(200).json(updated);
      return;
    }
    res.redirect('/backoffice/associations');
  } catch (err: any) {
    const message =
      err?.code === 11000 ? 'Une association avec ce nom existe déjà.' : err?.message || 'Erreur lors de la mise à jour.';
    if (wantsJson(req)) {
      res.status(400).json({ error: message });
      return;
    }
    res.status(400).render('backoffice/associations/form', {
      association: { _id: id, ...req.body },
      managers,
      isEdit: true,
      error: message
    });
  }
}

/**
 * POST /backoffice/associations/:id/toggle-status (admin uniquement)
 */
export async function toggleAssociationStatus(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderNotFound(req, res, 'Association introuvable.');
      return;
    }

    const association = await Association.findById(id);
    if (!association) {
      renderNotFound(req, res, 'Association introuvable.');
      return;
    }

    association.status = association.status === 'active' ? 'inactive' : 'active';
    await association.save();

    if (wantsJson(req)) {
      res.status(200).json({ message: 'Statut mis à jour', association });
      return;
    }
    res.redirect('/backoffice/associations');
  } catch (err) {
    console.error('Erreur changement statut association :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

/* ==================== GESTION DES ÉVÉNEMENTS ==================== */

/**
 * GET /backoffice/events
 */
export async function listBackofficeEvents(req: Request, res: Response): Promise<void> {
  try {
    const filter: Record<string, unknown> = {};
    if (req.session.userRole !== 'admin') {
      const managedIds = await getManagedAssociationIds(req.session.userId!);
      filter.association = { $in: managedIds };
    }

    const events = await Event.find(filter)
      .populate('association', 'name status')
      .sort({ date: 1 });

    const eventIds = events.map((e) => e._id);
    const counts =
      eventIds.length > 0
        ? await Registration.aggregate([
            { $match: { event: { $in: eventIds }, status: 'confirmed' } },
            { $group: { _id: '$event', count: { $sum: 1 } } }
          ])
        : [];

    const countMap = new Map<string, number>();
    for (const c of counts) {
      countMap.set(String(c._id), c.count);
    }

    const eventsWithCounts = events.map((event) => ({
      ...event.toObject(),
      confirmedCount: countMap.get(String(event._id)) || 0
    }));

    if (wantsJson(req)) {
      res.status(200).json(eventsWithCounts);
      return;
    }

    res.render('backoffice/events/index', { events: eventsWithCounts });
  } catch (err) {
    console.error('Erreur liste événements :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

/**
 * GET /backoffice/events/new
 */
export async function showCreateEventForm(req: Request, res: Response): Promise<void> {
  try {
    const associations = await getAccessibleAssociations(req);
    res.render('backoffice/events/form', {
      event: null,
      associations,
      isEdit: false,
      error: null
    });
  } catch (err) {
    console.error('Erreur formulaire création événement :', err);
    res.status(500).render('backoffice/error', {
      title: 'Erreur serveur',
      status: 500,
      message: 'Impossible de charger le formulaire.'
    });
  }
}

/**
 * POST /backoffice/events
 */
export async function createBackofficeEvent(req: Request, res: Response): Promise<void> {
  const associations = await getAccessibleAssociations(req);

  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const msg = errors.array()[0]?.msg || 'Données invalides.';
      if (wantsJson(req)) {
        res.status(400).json({ error: msg, errors: errors.array() });
        return;
      }
      res.status(400).render('backoffice/events/form', {
        event: req.body,
        associations,
        isEdit: false,
        error: msg
      });
      return;
    }

    const { title, description, date, location, capacity, category, published, association } = req.body;
    const event = await Event.create({
      title: String(title).trim(),
      description: String(description).trim(),
      date: new Date(date),
      location: String(location).trim(),
      capacity: Number(capacity),
      category: String(category).trim(),
      published: parsePublishedFlag(published),
      association
    });

    if (wantsJson(req)) {
      res.status(201).json(event);
      return;
    }
    res.redirect('/backoffice/events');
  } catch (err: any) {
    const message = err?.message || "Erreur lors de la création de l'événement.";
    if (wantsJson(req)) {
      res.status(400).json({ error: message });
      return;
    }
    res.status(400).render('backoffice/events/form', {
      event: req.body,
      associations,
      isEdit: false,
      error: message
    });
  }
}

/**
 * GET /backoffice/events/:id/edit
 */
export async function showEditEventForm(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    const [event, associations] = await Promise.all([
      Event.findById(id),
      getAccessibleAssociations(req)
    ]);

    if (!event) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    res.render('backoffice/events/form', {
      event,
      associations,
      isEdit: true,
      error: null
    });
  } catch (err) {
    console.error('Erreur formulaire édition événement :', err);
    res.status(500).render('backoffice/error', {
      title: 'Erreur serveur',
      status: 500,
      message: 'Impossible de charger le formulaire.'
    });
  }
}

/**
 * POST /backoffice/events/:id (ou PUT)
 */
export async function updateBackofficeEvent(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id);
  const associations = await getAccessibleAssociations(req);

  try {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const msg = errors.array()[0]?.msg || 'Données invalides.';
      if (wantsJson(req)) {
        res.status(400).json({ error: msg, errors: errors.array() });
        return;
      }
      res.status(400).render('backoffice/events/form', {
        event: { _id: id, ...req.body },
        associations,
        isEdit: true,
        error: msg
      });
      return;
    }

    const { title, description, date, location, capacity, category, published, association } = req.body;
    const updateData: Record<string, unknown> = {
      title: String(title).trim(),
      description: String(description).trim(),
      date: new Date(date),
      location: String(location).trim(),
      capacity: Number(capacity),
      category: String(category).trim(),
      published: parsePublishedFlag(published)
    };

    if (association) {
      updateData.association = association;
    }

    const updated = await Event.findByIdAndUpdate(id, updateData, {
      returnDocument: 'after',
      runValidators: true
    }).populate('association', 'name status');

    if (!updated) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    if (wantsJson(req)) {
      res.status(200).json(updated);
      return;
    }
    res.redirect('/backoffice/events');
  } catch (err: any) {
    const message = err?.message || "Erreur lors de la mise à jour de l'événement.";
    if (wantsJson(req)) {
      res.status(400).json({ error: message });
      return;
    }
    res.status(400).render('backoffice/events/form', {
      event: { _id: id, ...req.body },
      associations,
      isEdit: true,
      error: message
    });
  }
}

/**
 * POST /backoffice/events/:id/delete (ou DELETE)
 */
export async function deleteBackofficeEvent(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    const deleted = await Event.findByIdAndDelete(id);
    if (!deleted) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    await Registration.deleteMany({ event: id });

    if (wantsJson(req)) {
      res.status(200).json({ message: 'Événement supprimé' });
      return;
    }
    res.redirect('/backoffice/events');
  } catch (err) {
    console.error('Erreur suppression événement :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

/**
 * POST /backoffice/events/:id/toggle-publish
 */
export async function toggleEventPublish(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    const event = await Event.findById(id);
    if (!event) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    event.published = !event.published;
    await event.save();

    if (wantsJson(req)) {
      res.status(200).json({ message: 'Statut de publication mis à jour', event });
      return;
    }
    res.redirect('/backoffice/events');
  } catch (err) {
    console.error('Erreur publication événement :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

/**
 * GET /backoffice/events/:id/participants
 * Liste des étudiants inscrits à un événement
 */
export async function listEventParticipants(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    const event = await Event.findById(id).populate('association', 'name');
    if (!event) {
      renderNotFound(req, res, 'Événement introuvable.');
      return;
    }

    const registrations = await Registration.find({ event: id })
      .populate('user', 'name email role')
      .sort({ registeredAt: -1 });

    const confirmedCount = registrations.filter((r) => r.status === 'confirmed').length;

    if (wantsJson(req)) {
      res.status(200).json({
        event,
        confirmedCount,
        registrations
      });
      return;
    }

    res.render('backoffice/events/participants', {
      event,
      registrations,
      confirmedCount
    });
  } catch (err) {
    console.error('Erreur liste participants :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}
