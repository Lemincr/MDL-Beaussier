process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret-mdl-beaussier';

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../src/models/User';
import Association from '../src/models/Association';
import Event from '../src/models/Event';
import Registration from '../src/models/Registration';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/mdl_beaussier_front_test';

let server: http.Server;
let baseUrl = '';

class CookieClient {
  private cookies = new Map<string, string>();

  private extractCookies(res: globalThis.Response): void {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const [pair] = raw.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        const name = pair.slice(0, eqIdx).trim();
        const value = pair.slice(eqIdx + 1).trim();
        if (value === '' || raw.toLowerCase().includes('max-age=0')) {
          this.cookies.delete(name);
        } else {
          this.cookies.set(name, value);
        }
      }
    }
  }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async request(
    path: string,
    options: {
      method?: string;
      body?: Record<string, unknown> | URLSearchParams;
      accept?: 'application/json' | 'text/html';
      redirect?: 'manual' | 'follow';
    } = {}
  ) {
    const method = options.method || 'GET';
    const accept = options.accept || 'text/html';
    const headers: Record<string, string> = { Accept: accept };

    const cookieStr = this.cookieHeader();
    if (cookieStr) {
      headers.Cookie = cookieStr;
    }

    let bodyStr: string | undefined;
    if (options.body instanceof URLSearchParams) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      bodyStr = options.body.toString();
    } else if (options.body) {
      headers['Content-Type'] = 'application/json';
      bodyStr = JSON.stringify(options.body);
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: bodyStr,
      redirect: options.redirect || 'manual'
    });

    this.extractCookies(res);

    const text = await res.text();
    let json: any = null;
    if (res.headers.get('content-type')?.includes('application/json')) {
      json = JSON.parse(text);
    }

    return { status: res.status, headers: res.headers, text, json };
  }
}

before(async () => {
  const { default: app } = await import('../src/app');
  await mongoose.connect(TEST_MONGO_URI);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      if (addr && typeof addr !== 'string') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

beforeEach(async () => {
  await Registration.deleteMany({});
  await Event.deleteMany({});
  await Association.deleteMany({});
  await User.deleteMany({});
});

async function seedFrontData() {
  const passwordHash = await bcrypt.hash('password123', 10);

  const [admin, manager, student1, student2] = await User.create([
    { name: 'Admin MDL', email: 'admin@beaussier.fr', password: passwordHash, role: 'admin' },
    { name: 'Manager BDE', email: 'bde@beaussier.fr', password: passwordHash, role: 'manager' },
    { name: 'Emma Étudiante', email: 'emma@beaussier.fr', password: passwordHash, role: 'student' },
    { name: 'Hugo Étudiant', email: 'hugo@beaussier.fr', password: passwordHash, role: 'student' }
  ]);

  const [activeAsso, inactiveAsso] = await Association.create([
    {
      name: 'BDE Beaussier',
      description: 'Bureau des étudiants',
      contact: 'bde@beaussier.fr',
      status: 'active',
      manager: manager._id
    },
    {
      name: 'Club Archivé',
      description: 'Ancienne association',
      contact: 'old@beaussier.fr',
      status: 'inactive',
      manager: admin._id
    }
  ]);

  const [publishedEvent, limitedEvent, draftEvent] = await Event.create([
    {
      title: 'Soirée Intégration',
      description: 'Grande soirée étudiante',
      date: new Date('2027-02-10T20:00:00Z'),
      location: 'Foyer',
      capacity: 50,
      category: 'Soirée',
      published: true,
      association: activeAsso._id
    },
    {
      title: 'Atelier Cuisine',
      description: 'Places très limitées',
      date: new Date('2027-02-12T18:00:00Z'),
      location: 'Cafétéria',
      capacity: 1,
      category: 'Atelier',
      published: true,
      association: activeAsso._id
    },
    {
      title: 'Événement Brouillon',
      description: 'Pas encore publié',
      date: new Date('2027-03-01T14:00:00Z'),
      location: 'Salle B102',
      capacity: 30,
      category: 'Autre',
      published: false,
      association: activeAsso._id
    }
  ]);

  return {
    admin,
    manager,
    student1,
    student2,
    activeAsso,
    inactiveAsso,
    publishedEvent,
    limitedEvent,
    draftEvent
  };
}

test('Front public : accueil, associations actives, recherche/filtrage événements et vues EJS', async () => {
  const { activeAsso, inactiveAsso, publishedEvent, draftEvent } = await seedFrontData();
  const visitor = new CookieClient();

  // Accueil affiche les associations actives et événements publiés uniquement
  const home = await visitor.request('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /BDE Beaussier/);
  assert.doesNotMatch(home.text, /Club Archivé/);
  assert.match(home.text, /Soirée Intégration/);
  assert.doesNotMatch(home.text, /Événement Brouillon/);
  assert.match(home.text, /Connexion/);

  // Liste des associations
  const assos = await visitor.request('/associations');
  assert.equal(assos.status, 200);
  assert.match(assos.text, /BDE Beaussier/);
  assert.doesNotMatch(assos.text, /Club Archivé/);

  // Détail association active OK, inactive -> 404
  const assoDetail = await visitor.request(`/associations/${activeAsso._id}`);
  assert.equal(assoDetail.status, 200);
  assert.match(assoDetail.text, /Soirée Intégration/);

  const inactiveDetail = await visitor.request(`/associations/${inactiveAsso._id}`);
  assert.equal(inactiveDetail.status, 404);

  // Filtrage et recherche événements
  const searchMatch = await visitor.request('/events?search=Cuisine');
  assert.equal(searchMatch.status, 200);
  assert.match(searchMatch.text, /Atelier Cuisine/);
  assert.doesNotMatch(searchMatch.text, /Soirée Intégration/);

  const catMatch = await visitor.request('/events?category=Soir%C3%A9e');
  assert.equal(catMatch.status, 200);
  assert.match(catMatch.text, /Soirée Intégration/);
  assert.doesNotMatch(catMatch.text, /Atelier Cuisine/);

  // Fiche événement publié accessible, brouillon -> 404 pour visiteur
  const evDetail = await visitor.request(`/events/${publishedEvent._id}`);
  assert.equal(evDetail.status, 200);
  assert.match(evDetail.text, /Se connecter pour s'inscrire/);

  const draftDetail = await visitor.request(`/events/${draftEvent._id}`);
  assert.equal(draftDetail.status, 404);

  // Les routes API JSON continuent de répondre en JSON avec Accept: application/json
  const jsonEvents = await visitor.request('/events', { accept: 'application/json' });
  assert.equal(jsonEvents.status, 200);
  assert.equal(Array.isArray(jsonEvents.json), true);
});

test('Espace étudiant : inscription, double inscription bloquée, capacité max et annulation', async () => {
  const { limitedEvent } = await seedFrontData();
  const emma = new CookieClient();
  const hugo = new CookieClient();

  await emma.request('/login', {
    method: 'POST',
    accept: 'application/json',
    body: { email: 'emma@beaussier.fr', password: 'password123' }
  });

  await hugo.request('/login', {
    method: 'POST',
    accept: 'application/json',
    body: { email: 'hugo@beaussier.fr', password: 'password123' }
  });

  // Emma s'inscrit à l'événement de capacité 1 via le formulaire front
  const regEmma = await emma.request(`/events/${limitedEvent._id}/register`, {
    method: 'POST',
    body: new URLSearchParams()
  });
  assert.equal(regEmma.status, 302);
  assert.match(regEmma.headers.get('location') || '', /registered=1/);

  // Double inscription bloquée pour Emma
  const dupEmma = await emma.request(`/events/${limitedEvent._id}/register`, {
    method: 'POST',
    accept: 'application/json'
  });
  assert.equal(dupEmma.status, 400);

  // Capacité maximale atteinte : Hugo est refusé
  const fullHugo = await hugo.request(`/events/${limitedEvent._id}/register`, {
    method: 'POST',
    accept: 'application/json'
  });
  assert.equal(fullHugo.status, 400);
  assert.match(fullHugo.json.error, /capacité maximale/i);

  // Page Mes inscriptions d'Emma affiche bien l'événement
  const myRegs = await emma.request('/my-registrations');
  assert.equal(myRegs.status, 200);
  assert.match(myRegs.text, /Atelier Cuisine/);
  assert.match(myRegs.text, /Confirmée/);

  const emmaRegDoc = await Registration.findOne({ event: limitedEvent._id });
  assert.ok(emmaRegDoc);

  // Hugo ne peut pas annuler l'inscription d'Emma -> 403
  const forbiddenCancel = await hugo.request(`/registrations/${emmaRegDoc._id}/cancel`, {
    method: 'POST',
    accept: 'application/json'
  });
  assert.equal(forbiddenCancel.status, 403);

  // Emma annule son inscription -> libère la place pour Hugo
  const cancelEmma = await emma.request(`/registrations/${emmaRegDoc._id}/cancel`, {
    method: 'POST',
    body: new URLSearchParams({ redirectTo: '/my-registrations' })
  });
  assert.equal(cancelEmma.status, 302);
  assert.equal(cancelEmma.headers.get('location'), '/my-registrations?cancelled=1');

  // Hugo peut maintenant s'inscrire
  const okHugo = await hugo.request(`/events/${limitedEvent._id}/register`, {
    method: 'POST',
    accept: 'application/json'
  });
  assert.equal(okHugo.status, 201);
});

test('Protection des routes API CRUD : écriture interdite aux visiteurs et étudiants', async () => {
  const { activeAsso } = await seedFrontData();
  const anon = new CookieClient();
  const student = new CookieClient();

  await student.request('/login', {
    method: 'POST',
    accept: 'application/json',
    body: { email: 'emma@beaussier.fr', password: 'password123' }
  });

  // /users réservé à admin
  assert.equal((await anon.request('/users', { accept: 'application/json' })).status, 401);
  assert.equal((await student.request('/users', { accept: 'application/json' })).status, 403);

  // POST /associations et POST /events interdits aux étudiants
  assert.equal(
    (
      await student.request('/associations', {
        method: 'POST',
        accept: 'application/json',
        body: { name: 'Test', description: 'Test', contact: 'test@beaussier.fr' }
      })
    ).status,
    403
  );

  assert.equal(
    (
      await student.request('/events', {
        method: 'POST',
        accept: 'application/json',
        body: {
          title: 'Event pirate',
          description: 'Non autorisé',
          date: '2027-05-01T12:00:00Z',
          location: 'Hall',
          capacity: 10,
          category: 'Test',
          association: String(activeAsso._id)
        }
      })
    ).status,
    403
  );
});
