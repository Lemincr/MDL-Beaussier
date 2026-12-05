import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Association from '../models/Association';
import Event from '../models/Event';
import Registration from '../models/Registration';
import { wantsJson } from '../utils/http';

async function attachSpotCounts<T extends { _id: any; capacity: number; toObject?: () => any }>(
  events: T[]
) {
  if (events.length === 0) return [];

  const eventIds = events.map((ev) => ev._id);
  const counts = await Registration.aggregate([
    { $match: { event: { $in: eventIds }, status: 'confirmed' } },
    { $group: { _id: '$event', count: { $sum: 1 } } }
  ]);

  const countMap = new Map<string, number>();
  for (const item of counts) {
    countMap.set(String(item._id), item.count);
  }

  return events.map((ev) => {
    const plain = typeof ev.toObject === 'function' ? ev.toObject() : ev;
    const confirmedCount = countMap.get(String(ev._id)) || 0;
    const remainingSpots = Math.max(0, plain.capacity - confirmedCount);
    return {
      ...plain,
      confirmedCount,
      remainingSpots
    };
  });
}

function renderFrontError(req: Request, res: Response, status: number, title: string, message: string): void {
  if (wantsJson(req)) {
    res.status(status).json({ error: message });
    return;
  }
  res.status(status).render('front/error', { title, status, message });
}

export async function showHomePage(req: Request, res: Response): Promise<void> {
  try {
    const activeAssociations = await Association.find({ status: 'active' }).sort({ name: 1 });
    const activeAssoIds = activeAssociations.map((a) => a._id);

    const rawEvents = await Event.find({
      published: true,
      association: { $in: activeAssoIds }
    })
      .populate('association', 'name contact logo status')
      .sort({ date: 1 })
      .limit(6);

    const upcomingEvents = await attachSpotCounts(rawEvents);

    if (wantsJson(req)) {
      res.status(200).json({ associations: activeAssociations, upcomingEvents });
      return;
    }

    res.render('front/home', {
      associations: activeAssociations,
      upcomingEvents
    });
  } catch (err) {
    console.error('Erreur accueil :', err);
    renderFrontError(req, res, 500, 'Erreur serveur', "Impossible de charger la page d'accueil.");
  }
}

export async function showAssociationsPage(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (wantsJson(req)) {
    next();
    return;
  }

  try {
    const associations = await Association.find({ status: 'active' })
      .populate('manager', 'name email')
      .sort({ name: 1 });

    res.render('front/associations', { associations });
  } catch (err) {
    console.error('Erreur page associations :', err);
    renderFrontError(req, res, 500, 'Erreur serveur', 'Impossible de charger les associations.');
  }
}

export async function showAssociationDetailPage(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (wantsJson(req)) {
    next();
    return;
  }

  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderFrontError(req, res, 404, 'Association introuvable', "Cette association n'existe pas.");
      return;
    }

    const association = await Association.findById(id).populate('manager', 'name email');
    if (!association || association.status !== 'active') {
      renderFrontError(req, res, 404, 'Association introuvable', "Cette association n'est pas disponible.");
      return;
    }

    const rawEvents = await Event.find({
      association: association._id,
      published: true
    }).sort({ date: 1 });

    const events = await attachSpotCounts(rawEvents);

    res.render('front/associationDetail', { association, events });
  } catch (err) {
    console.error('Erreur fiche association :', err);
    renderFrontError(req, res, 500, 'Erreur serveur', "Impossible de charger la fiche de l'association.");
  }
}

export async function showEventsPage(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (wantsJson(req)) {
    next();
    return;
  }

  try {
    const activeAssociations = await Association.find({ status: 'active' }).sort({ name: 1 });
    const activeAssoIds = activeAssociations.map((a) => a._id);

    const search = req.query.search ? String(req.query.search).trim() : '';
    const category = req.query.category ? String(req.query.category).trim() : '';
    const association = req.query.association ? String(req.query.association).trim() : '';

    const filter: Record<string, any> = {
      published: true,
      association: { $in: activeAssoIds }
    };

    if (category) {
      filter.category = category;
    }

    if (association && mongoose.Types.ObjectId.isValid(association)) {
      const isAllowed = activeAssoIds.some((id) => String(id) === association);
      filter.association = isAllowed ? association : null;
    }

    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ];
    }

    const [rawEvents, categories] = await Promise.all([
      Event.find(filter)
        .populate('association', 'name contact logo status')
        .sort({ date: 1 }),
      Event.distinct('category', { published: true, association: { $in: activeAssoIds } })
    ]);

    const events = await attachSpotCounts(rawEvents);

    res.render('front/events', {
      events,
      associations: activeAssociations,
      categories: categories.sort(),
      filters: { search, category, association }
    });
  } catch (err) {
    console.error('Erreur catalogue événements :', err);
    renderFrontError(req, res, 500, 'Erreur serveur', 'Impossible de charger les événements.');
  }
}

export async function showEventDetailPage(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (wantsJson(req)) {
    next();
    return;
  }

  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      renderFrontError(req, res, 404, 'Événement introuvable', "Cet événement n'existe pas.");
      return;
    }

    const event = await Event.findById(id).populate(
      'association',
      'name description contact logo status manager'
    );

    if (!event) {
      renderFrontError(req, res, 404, 'Événement introuvable', "Cet événement n'existe pas.");
      return;
    }

    const assoDoc = event.association as any;
    const isStaff =
      req.session.userRole === 'admin' ||
      (req.session.userRole === 'manager' &&
        assoDoc &&
        assoDoc.manager &&
        String(assoDoc.manager) === req.session.userId);

    if ((!event.published || (assoDoc && assoDoc.status !== 'active')) && !isStaff) {
      renderFrontError(req, res, 404, 'Événement introuvable', "Cet événement n'est pas publié.");
      return;
    }

    const confirmedCount = await Registration.countDocuments({
      event: event._id,
      status: 'confirmed'
    });
    const remainingSpots = Math.max(0, event.capacity - confirmedCount);

    let userRegistration = null;
    if (req.session.userId) {
      userRegistration = await Registration.findOne({
        user: req.session.userId,
        event: event._id
      });
    }

    const successMessage =
      req.query.registered === '1'
        ? 'Votre inscription est confirmée.'
        : req.query.cancelled === '1'
        ? 'Votre inscription a été annulée.'
        : null;

    const errorMessage = req.query.error ? String(req.query.error) : null;

    res.render('front/eventDetail', {
      event,
      confirmedCount,
      remainingSpots,
      userRegistration,
      successMessage,
      errorMessage
    });
  } catch (err) {
    console.error('Erreur détail événement :', err);
    renderFrontError(req, res, 500, 'Erreur serveur', "Impossible de charger la fiche de l'événement.");
  }
}

export async function registerCurrentUserToEvent(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.session.userId!;
    const eventId = String(req.params.id);

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      renderFrontError(req, res, 404, 'Événement introuvable', "Cet événement n'existe pas.");
      return;
    }

    const event = await Event.findById(eventId).populate('association', 'status');
    const assoDoc = event?.association as any;

    if (!event || !event.published || (assoDoc && assoDoc.status !== 'active')) {
      renderFrontError(req, res, 404, 'Événement introuvable', "Cet événement n'est pas ouvert aux inscriptions.");
      return;
    }

    const existing = await Registration.findOne({ user: userId, event: event._id });
    if (existing && existing.status === 'confirmed') {
      const msg = 'Vous êtes déjà inscrit à cet événement.';
      if (wantsJson(req)) {
        res.status(400).json({ error: msg });
        return;
      }
      res.redirect(`/events/${event._id}?error=${encodeURIComponent(msg)}`);
      return;
    }

    const confirmedCount = await Registration.countDocuments({
      event: event._id,
      status: 'confirmed'
    });

    if (confirmedCount >= event.capacity) {
      const msg = 'La capacité maximale de cet événement est atteinte.';
      if (wantsJson(req)) {
        res.status(400).json({ error: msg });
        return;
      }
      res.redirect(`/events/${event._id}?error=${encodeURIComponent(msg)}`);
      return;
    }

    let registration;
    if (existing && existing.status === 'cancelled') {
      existing.status = 'confirmed';
      existing.registeredAt = new Date();
      registration = await existing.save();
    } else {
      registration = await Registration.create({
        user: userId,
        event: event._id,
        status: 'confirmed'
      });
    }

    if (wantsJson(req)) {
      res.status(201).json(registration);
      return;
    }

    res.redirect(`/events/${event._id}?registered=1`);
  } catch (err: any) {
    const msg =
      err?.code === 11000
        ? 'Vous êtes déjà inscrit à cet événement.'
        : "Erreur lors de l'inscription.";

    if (wantsJson(req)) {
      res.status(400).json({ error: msg });
      return;
    }
    res.redirect(`/events/${req.params.id}?error=${encodeURIComponent(msg)}`);
  }
}

export async function showMyRegistrations(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.session.userId!;
    const registrations = await Registration.find({ user: userId })
      .populate({
        path: 'event',
        populate: { path: 'association', select: 'name contact' }
      })
      .sort({ registeredAt: -1 });

    if (wantsJson(req)) {
      res.status(200).json(registrations);
      return;
    }

    const successMessage =
      req.query.cancelled === '1' ? 'Votre inscription a bien été annulée.' : null;
    const errorMessage = req.query.error ? String(req.query.error) : null;

    res.render('front/myRegistrations', {
      registrations,
      successMessage,
      errorMessage
    });
  } catch (err) {
    console.error('Erreur mes inscriptions :', err);
    renderFrontError(req, res, 500, 'Erreur serveur', 'Impossible de charger vos inscriptions.');
  }
}

export async function cancelOwnRegistration(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.session.userId!;
    const regId = String(req.params.id);

    if (!mongoose.Types.ObjectId.isValid(regId)) {
      renderFrontError(req, res, 404, 'Inscription introuvable', "Cette inscription n'existe pas.");
      return;
    }

    const registration = await Registration.findById(regId);
    if (!registration) {
      renderFrontError(req, res, 404, 'Inscription introuvable', "Cette inscription n'existe pas.");
      return;
    }

    if (String(registration.user) !== userId && req.session.userRole !== 'admin') {
      renderFrontError(req, res, 403, 'Accès refusé', 'Vous ne pouvez annuler que vos propres inscriptions.');
      return;
    }

    registration.status = 'cancelled';
    await registration.save();

    if (wantsJson(req)) {
      res.status(200).json({ message: 'Inscription annulée', registration });
      return;
    }

    const redirectTo =
      req.body && req.body.redirectTo === '/my-registrations'
        ? '/my-registrations?cancelled=1'
        : `/events/${registration.event}?cancelled=1`;

    res.redirect(redirectTo);
  } catch (err) {
    console.error('Erreur annulation inscription :', err);
    renderFrontError(req, res, 500, 'Erreur serveur', "Impossible d'annuler cette inscription.");
  }
}
