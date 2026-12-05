import { Router } from 'express';
import { requireAuth } from '../middlewares/auth';
import {
  showHomePage,
  showAssociationsPage,
  showAssociationDetailPage,
  showEventsPage,
  showEventDetailPage,
  registerCurrentUserToEvent,
  showMyRegistrations,
  cancelOwnRegistration
} from '../controllers/frontController';

const router = Router();

router.get('/', showHomePage);
router.get('/associations', showAssociationsPage);
router.get('/associations/:id', showAssociationDetailPage);
router.get('/events', showEventsPage);
router.get('/events/:id', showEventDetailPage);

router.post('/events/:id/register', requireAuth, registerCurrentUserToEvent);
router.get('/my-registrations', requireAuth, showMyRegistrations);
router.post('/registrations/:id/cancel', requireAuth, cancelOwnRegistration);

export default router;
