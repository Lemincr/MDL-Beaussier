import { Request, Response } from 'express';
import Registration from '../models/Registration';
import Event from '../models/Event';
import Association from '../models/Association';

export async function listRegistrations(req: Request, res: Response) {
  try {
    const filter: Record<string, any> = {};

    if (req.session.userRole === 'admin') {
      if (req.query.user) filter.user = req.query.user;
      if (req.query.event) filter.event = req.query.event;
    } else if (req.session.userRole === 'manager') {
      const managedAssos = await Association.find({ manager: req.session.userId }).select('_id');
      const managedEvents = await Event.find({
        association: { $in: managedAssos.map((a) => a._id) }
      }).select('_id');
      const allowedEventIds = managedEvents.map((e) => String(e._id));

      if (req.query.event) {
        if (!allowedEventIds.includes(String(req.query.event))) {
          res.status(403).json({ error: 'Accès refusé pour cet événement.' });
          return;
        }
        filter.event = req.query.event;
      } else {
        filter.event = { $in: allowedEventIds };
      }
    } else {
      filter.user = req.session.userId;
      if (req.query.event) filter.event = req.query.event;
    }

    if (req.query.status) {
      filter.status = req.query.status;
    }

    const registrations = await Registration.find(filter)
      .populate('user', 'name email role')
      .populate('event', 'title date location capacity');

    res.status(200).json(registrations);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}

export async function getRegistrationById(req: Request, res: Response) {
  try {
    const registration = await Registration.findById(req.params.id)
      .populate('user', 'name email role')
      .populate('event', 'title date location capacity');

    if (!registration) {
      res.status(404).json({ error: 'Inscription introuvable' });
      return;
    }

    const ownerId = (registration.user as any)?._id
      ? String((registration.user as any)._id)
      : String(registration.user);

    if (req.session.userRole !== 'admin' && ownerId !== req.session.userId) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }

    res.status(200).json(registration);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}

export async function createRegistration(req: Request, res: Response) {
  try {
    const user =
      req.session.userRole === 'admin' && req.body.user ? req.body.user : req.session.userId;
    const { event } = req.body;

    if (!event) {
      res.status(400).json({ error: "L'événement est requis." });
      return;
    }

    const targetEvent = await Event.findById(event);
    if (!targetEvent) {
      res.status(404).json({ error: 'Événement introuvable' });
      return;
    }

    const existing = await Registration.findOne({ user, event });
    if (existing && existing.status === 'confirmed') {
      res.status(400).json({ error: 'Vous êtes déjà inscrit à cet événement.' });
      return;
    }

    const confirmedCount = await Registration.countDocuments({
      event,
      status: 'confirmed'
    });

    if (confirmedCount >= targetEvent.capacity) {
      res.status(400).json({ error: 'La capacité maximale de cet événement est atteinte.' });
      return;
    }

    if (existing && existing.status === 'cancelled') {
      existing.status = 'confirmed';
      existing.registeredAt = new Date();
      await existing.save();
      res.status(200).json(existing);
      return;
    }

    const registration = await Registration.create({ user, event });
    res.status(201).json(registration);
  } catch (err: any) {
    if (err.code === 11000) {
      res.status(400).json({ error: 'Vous êtes déjà inscrit à cet événement.' });
      return;
    }
    res.status(400).json({ error: err.message });
  }
}

export async function updateRegistration(req: Request, res: Response) {
  try {
    const existing = await Registration.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Inscription introuvable' });
      return;
    }

    if (req.session.userRole !== 'admin' && String(existing.user) !== req.session.userId) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }

    const updateData =
      req.session.userRole === 'admin' ? req.body : { status: req.body.status };

    const updated = await Registration.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true
    });

    res.status(200).json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
}

export async function deleteRegistration(req: Request, res: Response) {
  try {
    const existing = await Registration.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Inscription introuvable' });
      return;
    }

    if (req.session.userRole !== 'admin' && String(existing.user) !== req.session.userId) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }

    await Registration.findByIdAndDelete(req.params.id);
    res.status(200).json({ message: 'Inscription supprimée' });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}
