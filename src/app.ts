import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import methodOverride from 'method-override';
import './types/session';
import frontRoutes from './routes/frontRoutes';
import userRoutes from './routes/userRoutes';
import associationRoutes from './routes/associationRoutes';
import eventRoutes from './routes/eventRoutes';
import registrationRoutes from './routes/registrationRoutes';
import authRoutes from './routes/authRoutes';
import backofficeRoutes from './routes/backofficeRoutes';
import { wantsJson } from './utils/http';

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(process.cwd(), 'src', 'views'));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(methodOverride('_method'));
app.use(express.static(path.join(process.cwd(), 'public')));
app.use('/bootstrap', express.static(path.join(process.cwd(), 'node_modules', 'bootstrap', 'dist')));

const sessionSecret = process.env.SESSION_SECRET || 'mdl-beaussier-dev-secret';
const mongoUrl = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/mdl_beaussier';

app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: process.env.NODE_ENV === 'test' ? undefined : MongoStore.create({ mongoUrl }),
    cookie: {
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 // 24 heures
    }
  })
);

app.use((req: Request, res: Response, next: NextFunction) => {
  res.locals.currentUser = req.session.userId
    ? {
        id: req.session.userId,
        name: req.session.userName,
        email: req.session.userEmail,
        role: req.session.userRole
      }
    : null;
  next();
});

app.use('/', authRoutes);
app.use('/backoffice', backofficeRoutes);
app.use('/', frontRoutes);
app.use('/', userRoutes);
app.use('/', associationRoutes);
app.use('/', eventRoutes);
app.use('/', registrationRoutes);

app.use((req: Request, res: Response) => {
  if (wantsJson(req)) {
    res.status(404).json({ error: 'Route non trouvée' });
    return;
  }
  res.status(404).render('front/error', {
    title: 'Page introuvable',
    status: 404,
    message: "La page que vous cherchez n'existe pas."
  });
});

app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  console.error(err);
  if (wantsJson(req)) {
    res.status(500).json({ error: 'Erreur interne du serveur' });
    return;
  }
  res.status(500).render('front/error', {
    title: 'Erreur serveur',
    status: 500,
    message: 'Une erreur interne est survenue.'
  });
});

export default app;
