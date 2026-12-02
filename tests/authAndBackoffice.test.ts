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

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/mdl_beaussier_test';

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
    const accept = options.accept || 'application/json';
    const headers: Record<string, string> = {
      Accept: accept
    };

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

    return {
      status: res.status,
      headers: res.headers,
      text,
      json
    };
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

async function seedFixture() {
  const passwordHash = await bcrypt.hash('password123', 10);

  const [admin, manager1, manager2, student1, student2] = await User.create([
    { name: 'Admin MDL', email: 'admin@beaussier.fr', password: passwordHash, role: 'admin' },
    { name: 'Manager BDE', email: 'bde@beaussier.fr', password: passwordHash, role: 'manager' },
    { name: 'Manager BDS', email: 'bds@beaussier.fr', password: passwordHash, role: 'manager' },
    { name: 'Emma Étudiante', email: 'emma@beaussier.fr', password: passwordHash, role: 'student' },
    { name: 'Hugo Étudiant', email: 'hugo@beaussier.fr', password: passwordHash, role: 'student' }
  ]);

  const [assoBde, assoBds] = await Association.create([
    {
      name: 'BDE Beaussier',
      description: 'Bureau des étudiants',
      contact: 'bde@beaussier.fr',
      status: 'active',
      manager: manager1._id
    },
    {
      name: 'BDS Beaussier',
      description: 'Bureau des sports',
      contact: 'bds@beaussier.fr',
      status: 'active',
      manager: manager2._id
    }
  ]);

  const [eventBde, eventBds] = await Event.create([
    {
      title: 'Soirée Rentrée',
      description: 'Soirée étudiante',
      date: new Date('2027-01-15T20:00:00Z'),
      location: 'Foyer',
      capacity: 50,
      category: 'Soirée',
      published: false,
      association: assoBde._id
    },
    {
      title: 'Tournoi Futsal',
      description: 'Tournoi sportif',
      date: new Date('2027-01-20T14:00:00Z'),
      location: 'Gymnase',
      capacity: 20,
      category: 'Sport',
      published: true,
      association: assoBds._id
    }
  ]);

  await Registration.create([
    { user: student1._id, event: eventBde._id, status: 'confirmed' },
    { user: student2._id, event: eventBde._id, status: 'cancelled' }
  ]);

  return { admin, manager1, manager2, student1, student2, assoBde, assoBds, eventBde, eventBds };
}

test('Authentification : inscription avec bcrypt, validation, login et logout', async () => {
  const client = new CookieClient();

  // Pages formulaires HTML accessibles
  const getLogin = await client.request('/login', { accept: 'text/html' });
  assert.equal(getLogin.status, 200);
  assert.match(getLogin.text, /Connexion/);

  const getRegister = await client.request('/register', { accept: 'text/html' });
  assert.equal(getRegister.status, 200);
  assert.match(getRegister.text, /Inscription/);

  // Validation mot de passe trop court
  const badReg = await client.request('/register', {
    method: 'POST',
    body: { name: 'Test', email: 'test@beaussier.fr', password: '123' }
  });
  assert.equal(badReg.status, 400);

  // Inscription valide
  const regRes = await client.request('/register', {
    method: 'POST',
    body: { name: 'Nouvel Étudiant', email: 'nouveau@beaussier.fr', password: 'secret123' }
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.json.user.role, 'student');

  // Vérification du hachage bcrypt en base
  const savedUser = await User.findOne({ email: 'nouveau@beaussier.fr' });
  assert.ok(savedUser);
  assert.notEqual(savedUser.password, 'secret123');
  assert.equal(await bcrypt.compare('secret123', savedUser.password), true);

  // Refus doublon email
  const dupRes = await client.request('/register', {
    method: 'POST',
    body: { name: 'Autre', email: 'nouveau@beaussier.fr', password: 'secret123' }
  });
  assert.equal(dupRes.status, 400);

  // Déconnexion
  const logoutRes = await client.request('/logout', { method: 'POST' });
  assert.equal(logoutRes.status, 200);

  // Login avec mauvais mot de passe
  const badLogin = await client.request('/login', {
    method: 'POST',
    body: { email: 'nouveau@beaussier.fr', password: 'wrongpassword' }
  });
  assert.equal(badLogin.status, 401);

  // Login avec bon mot de passe
  const okLogin = await client.request('/login', {
    method: 'POST',
    body: { email: 'nouveau@beaussier.fr', password: 'secret123' }
  });
  assert.equal(okLogin.status, 200);
  assert.equal(okLogin.json.user.email, 'nouveau@beaussier.fr');
});

test('Middlewares de sécurité : requireAuth et requireRole (student bloqué, redirections)', async () => {
  await seedFixture();
  const anon = new CookieClient();

  // Anonyme JSON -> 401
  const anonJson = await anon.request('/backoffice', { accept: 'application/json' });
  assert.equal(anonJson.status, 401);

  // Anonyme HTML -> 302 /login
  const anonHtml = await anon.request('/backoffice', { accept: 'text/html' });
  assert.equal(anonHtml.status, 302);
  assert.equal(anonHtml.headers.get('location'), '/login');

  // Étudiant connecté -> 403 sur le backoffice
  const studentClient = new CookieClient();
  const loginStudent = await studentClient.request('/login', {
    method: 'POST',
    body: { email: 'emma@beaussier.fr', password: 'password123' }
  });
  assert.equal(loginStudent.status, 200);

  const studentBoJson = await studentClient.request('/backoffice', { accept: 'application/json' });
  assert.equal(studentBoJson.status, 403);

  const studentBoHtml = await studentClient.request('/backoffice', { accept: 'text/html' });
  assert.equal(studentBoHtml.status, 403);
  assert.match(studentBoHtml.text, /Accès refusé/);
});

test('Droits Manager : gestion limitée à son association et ses événements', async () => {
  const { assoBde, assoBds, eventBde, eventBds } = await seedFixture();
  const mgr1 = new CookieClient();

  // Connexion manager BDE via formulaire HTML -> redirection vers /backoffice
  const formLogin = await mgr1.request('/login', {
    method: 'POST',
    accept: 'text/html',
    body: new URLSearchParams({ email: 'bde@beaussier.fr', password: 'password123' })
  });
  assert.equal(formLogin.status, 302);
  assert.equal(formLogin.headers.get('location'), '/backoffice');

  // Liste des associations : voit uniquement BDE
  const assos = await mgr1.request('/backoffice/associations');
  assert.equal(assos.status, 200);
  assert.equal(assos.json.length, 1);
  assert.equal(assos.json[0].name, 'BDE Beaussier');

  // Ne peut pas créer une association (admin only) -> 403
  const createAssoDenied = await mgr1.request('/backoffice/associations', {
    method: 'POST',
    body: { name: 'Club Échecs', description: 'Échecs', contact: 'echecs@beaussier.fr' }
  });
  assert.equal(createAssoDenied.status, 403);

  // Ne peut pas activer/désactiver une association (admin only) -> 403
  const toggleDenied = await mgr1.request(`/backoffice/associations/${assoBde._id}/toggle-status`, {
    method: 'POST'
  });
  assert.equal(toggleDenied.status, 403);

  // Peut modifier sa propre association (mais status reste inchangé)
  const updateOwnAsso = await mgr1.request(`/backoffice/associations/${assoBde._id}`, {
    method: 'POST',
    body: {
      name: 'BDE Beaussier Modifié',
      description: 'Nouvelle description',
      contact: 'contact-bde@beaussier.fr',
      status: 'inactive'
    }
  });
  assert.equal(updateOwnAsso.status, 200);
  assert.equal(updateOwnAsso.json.name, 'BDE Beaussier Modifié');
  assert.equal(updateOwnAsso.json.status, 'active');

  // Ne peut pas modifier l'association BDS d'un autre manager -> 403
  const updateOtherAsso = await mgr1.request(`/backoffice/associations/${assoBds._id}`, {
    method: 'POST',
    body: { name: 'Hack', description: 'Hack', contact: 'hack@beaussier.fr' }
  });
  assert.equal(updateOtherAsso.status, 403);

  // Liste des événements : voit uniquement les événements du BDE
  const eventsRes = await mgr1.request('/backoffice/events');
  assert.equal(eventsRes.status, 200);
  assert.equal(eventsRes.json.length, 1);
  assert.equal(eventsRes.json[0].title, 'Soirée Rentrée');
  assert.equal(eventsRes.json[0].confirmedCount, 1);

  // Peut publier son propre événement
  const publishOwn = await mgr1.request(`/backoffice/events/${eventBde._id}/toggle-publish`, {
    method: 'POST'
  });
  assert.equal(publishOwn.status, 200);
  assert.equal(publishOwn.json.event.published, true);

  // Peut voir les participants de son événement
  const participantsOwn = await mgr1.request(`/backoffice/events/${eventBde._id}/participants`);
  assert.equal(participantsOwn.status, 200);
  assert.equal(participantsOwn.json.confirmedCount, 1);
  assert.equal(participantsOwn.json.registrations.length, 2);

  // Ne peut pas créer un événement pour le BDS -> 403
  const createOtherEvent = await mgr1.request('/backoffice/events', {
    method: 'POST',
    body: {
      title: 'Faux tournoi',
      description: 'Test',
      date: '2027-02-01T10:00:00Z',
      location: 'Salle 1',
      capacity: 10,
      category: 'Sport',
      association: String(assoBds._id)
    }
  });
  assert.equal(createOtherEvent.status, 403);

  // Ne peut pas modifier, supprimer ou voir les participants d'un événement du BDS -> 403
  assert.equal(
    (await mgr1.request(`/backoffice/events/${eventBds._id}/toggle-publish`, { method: 'POST' })).status,
    403
  );
  assert.equal(
    (await mgr1.request(`/backoffice/events/${eventBds._id}/delete`, { method: 'POST' })).status,
    403
  );
  assert.equal(
    (await mgr1.request(`/backoffice/events/${eventBds._id}/participants`)).status,
    403
  );
});

test('Droits Admin et vues Back-office : CRUD complet, activation, publication et inscrits', async () => {
  const { manager1, assoBde, eventBde } = await seedFixture();
  const adminClient = new CookieClient();

  const loginRes = await adminClient.request('/login', {
    method: 'POST',
    body: { email: 'admin@beaussier.fr', password: 'password123' }
  });
  assert.equal(loginRes.status, 200);

  // Dashboard HTML et toutes les vues back-office se rendent sans erreur
  const dashHtml = await adminClient.request('/backoffice', { accept: 'text/html' });
  assert.equal(dashHtml.status, 200);
  assert.match(dashHtml.text, /Tableau de bord/);

  const assosHtml = await adminClient.request('/backoffice/associations', { accept: 'text/html' });
  assert.equal(assosHtml.status, 200);
  assert.match(assosHtml.text, /BDE Beaussier/);
  assert.match(assosHtml.text, /BDS Beaussier/);

  const newAssoHtml = await adminClient.request('/backoffice/associations/new', { accept: 'text/html' });
  assert.equal(newAssoHtml.status, 200);

  const editAssoHtml = await adminClient.request(`/backoffice/associations/${assoBde._id}/edit`, {
    accept: 'text/html'
  });
  assert.equal(editAssoHtml.status, 200);

  // Création d'une association par admin
  const createdAsso = await adminClient.request('/backoffice/associations', {
    method: 'POST',
    body: {
      name: 'Club Photo',
      description: 'Photographie et labo argentique',
      contact: 'photo@beaussier.fr',
      manager: String(manager1._id),
      status: 'active'
    }
  });
  assert.equal(createdAsso.status, 201);

  // Activation / désactivation par admin
  const toggledAsso = await adminClient.request(`/backoffice/associations/${createdAsso.json._id}/toggle-status`, {
    method: 'POST'
  });
  assert.equal(toggledAsso.status, 200);
  assert.equal(toggledAsso.json.association.status, 'inactive');

  // Création, modification, publication et suppression d'événement par admin
  const createdEvent = await adminClient.request('/backoffice/events', {
    method: 'POST',
    body: {
      title: 'Exposition Photo',
      description: 'Vernissage annuel',
      date: '2027-03-10T17:00:00Z',
      location: 'Hall Principal',
      capacity: 60,
      category: 'Culture',
      published: false,
      association: String(createdAsso.json._id)
    }
  });
  assert.equal(createdEvent.status, 201);

  const updatedEvent = await adminClient.request(`/backoffice/events/${createdEvent.json._id}`, {
    method: 'POST',
    body: {
      title: 'Exposition Photo Printemps',
      description: 'Vernissage annuel mis à jour',
      date: '2027-03-12T17:00:00Z',
      location: 'Hall A',
      capacity: 80,
      category: 'Culture',
      published: true,
      association: String(createdAsso.json._id)
    }
  });
  assert.equal(updatedEvent.status, 200);
  assert.equal(updatedEvent.json.title, 'Exposition Photo Printemps');
  assert.equal(updatedEvent.json.published, true);

  // Vues HTML événements et participants
  const eventsHtml = await adminClient.request('/backoffice/events', { accept: 'text/html' });
  assert.equal(eventsHtml.status, 200);
  assert.match(eventsHtml.text, /Exposition Photo Printemps/);

  const newEventHtml = await adminClient.request('/backoffice/events/new', { accept: 'text/html' });
  assert.equal(newEventHtml.status, 200);

  const editEventHtml = await adminClient.request(`/backoffice/events/${createdEvent.json._id}/edit`, {
    accept: 'text/html'
  });
  assert.equal(editEventHtml.status, 200);

  const participantsHtml = await adminClient.request(`/backoffice/events/${eventBde._id}/participants`, {
    accept: 'text/html'
  });
  assert.equal(participantsHtml.status, 200);
  assert.match(participantsHtml.text, /Emma Étudiante/);
  assert.match(participantsHtml.text, /emma@beaussier\.fr/);

  // Suppression d'événement
  const deletedEvent = await adminClient.request(`/backoffice/events/${createdEvent.json._id}/delete`, {
    method: 'POST'
  });
  assert.equal(deletedEvent.status, 200);
  assert.equal(await Event.findById(createdEvent.json._id), null);
});
