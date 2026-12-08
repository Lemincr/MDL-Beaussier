process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret-mdl-beaussier';

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

import User from '../src/models/User';
import PasswordResetToken from '../src/models/PasswordResetToken';
import { sentEmails, clearSentEmails } from '../src/services/mailer';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/mdl_beaussier_reset_test';

let server: http.Server;
let baseUrl = '';

async function request(
  path: string,
  options: {
    method?: string;
    body?: Record<string, unknown> | URLSearchParams;
    accept?: 'application/json' | 'text/html';
  } = {}
) {
  const method = options.method || 'GET';
  const accept = options.accept || 'text/html';
  const headers: Record<string, string> = { Accept: accept };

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
    redirect: 'manual'
  });

  const text = await res.text();
  let json: any = null;
  if (res.headers.get('content-type')?.includes('application/json')) {
    json = JSON.parse(text);
  }

  return { status: res.status, headers: res.headers, text, json };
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
  clearSentEmails();
  await PasswordResetToken.deleteMany({});
  await User.deleteMany({});
});

test('Mot de passe oublié : lien sécurisé, haché en base, usage unique et réinitialisation', async () => {
  const passwordHash = await bcrypt.hash('oldpassword123', 10);
  const user = await User.create({
    name: 'Emma Étudiante',
    email: 'emma@beaussier.fr',
    password: passwordHash,
    role: 'student'
  });

  // Page login contient le lien "Mot de passe oublié ?"
  const loginPage = await request('/login');
  assert.equal(loginPage.status, 200);
  assert.match(loginPage.text, /\/forgot-password/);

  // Page forgot-password accessible
  const forgotPage = await request('/forgot-password');
  assert.equal(forgotPage.status, 200);
  assert.match(forgotPage.text, /Mot de passe oublié/);

  // Email inconnu : même message générique, aucun email envoyé
  const unknownRes = await request('/forgot-password', {
    method: 'POST',
    accept: 'application/json',
    body: { email: 'inconnu@beaussier.fr' }
  });
  assert.equal(unknownRes.status, 200);
  assert.equal(sentEmails.length, 0);

  // Email existant : email envoyé avec un token aléatoire de 64 caractères hex (256 bits)
  const validRes = await request('/forgot-password', {
    method: 'POST',
    accept: 'application/json',
    body: { email: 'emma@beaussier.fr' }
  });
  assert.equal(validRes.status, 200);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'emma@beaussier.fr');

  const match = sentEmails[0].resetUrl.match(/\/reset-password\/([a-f0-9]{64})$/);
  assert.ok(match, 'Le lien doit contenir un token hexadécimal de 64 caractères');
  const rawToken = match[1];

  // Le token brut ne doit PAS être stocké en clair dans MongoDB (uniquement son hash SHA-256)
  const dbToken = await PasswordResetToken.findOne({ user: user._id });
  assert.ok(dbToken);
  assert.notEqual(dbToken.tokenHash, rawToken);
  assert.equal(dbToken.used, false);

  // Un faux token est refusé
  const fakeCheck = await request('/reset-password/0000000000000000000000000000000000000000000000000000000000000000', {
    accept: 'application/json'
  });
  assert.equal(fakeCheck.status, 400);

  // Le vrai lien affiche le formulaire de réinitialisation
  const resetPage = await request(`/reset-password/${rawToken}`);
  assert.equal(resetPage.status, 200);
  assert.match(resetPage.text, /Nouveau mot de passe/);

  // Mots de passe différents refusés sans consommer le lien
  const mismatch = await request(`/reset-password/${rawToken}`, {
    method: 'POST',
    accept: 'application/json',
    body: { password: 'newpassword123', confirmPassword: 'differentpassword' }
  });
  assert.equal(mismatch.status, 400);

  // Réinitialisation réussie
  const resetOk = await request(`/reset-password/${rawToken}`, {
    method: 'POST',
    body: new URLSearchParams({
      password: 'newpassword123',
      confirmPassword: 'newpassword123'
    })
  });
  assert.equal(resetOk.status, 302);
  assert.equal(resetOk.headers.get('location'), '/login?reset=1');

  // Ancien mot de passe refusé, nouveau mot de passe accepté
  const oldLogin = await request('/login', {
    method: 'POST',
    accept: 'application/json',
    body: { email: 'emma@beaussier.fr', password: 'oldpassword123' }
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await request('/login', {
    method: 'POST',
    accept: 'application/json',
    body: { email: 'emma@beaussier.fr', password: 'newpassword123' }
  });
  assert.equal(newLogin.status, 200);

  // Usage unique : impossible de réutiliser le même lien (GET et POST)
  const reuseGet = await request(`/reset-password/${rawToken}`, { accept: 'application/json' });
  assert.equal(reuseGet.status, 400);

  const reusePost = await request(`/reset-password/${rawToken}`, {
    method: 'POST',
    accept: 'application/json',
    body: { password: 'anotherpassword', confirmPassword: 'anotherpassword' }
  });
  assert.equal(reusePost.status, 400);
});

test('Mot de passe oublié : expiration et invalidation des anciens liens', async () => {
  const passwordHash = await bcrypt.hash('password123', 10);
  const user = await User.create({
    name: 'Hugo Étudiant',
    email: 'hugo@beaussier.fr',
    password: passwordHash,
    role: 'student'
  });

  // 1ère demande
  await request('/forgot-password', {
    method: 'POST',
    accept: 'application/json',
    body: { email: 'hugo@beaussier.fr' }
  });
  const firstToken = sentEmails[0].resetUrl.split('/reset-password/')[1];

  // 2ème demande -> invalide la 1ère
  await request('/forgot-password', {
    method: 'POST',
    accept: 'application/json',
    body: { email: 'hugo@beaussier.fr' }
  });
  const secondToken = sentEmails[1].resetUrl.split('/reset-password/')[1];
  assert.notEqual(firstToken, secondToken);

  const firstRes = await request(`/reset-password/${firstToken}`, { accept: 'application/json' });
  assert.equal(firstRes.status, 400);

  // Simuler l'expiration du 2ème token
  await PasswordResetToken.updateOne(
    { user: user._id },
    { $set: { expiresAt: new Date(Date.now() - 1000) } }
  );

  const expiredGet = await request(`/reset-password/${secondToken}`, { accept: 'application/json' });
  assert.equal(expiredGet.status, 400);

  const expiredPost = await request(`/reset-password/${secondToken}`, {
    method: 'POST',
    accept: 'application/json',
    body: { password: 'newpassword123', confirmPassword: 'newpassword123' }
  });
  assert.equal(expiredPost.status, 400);
});

test('Hachage bcrypt : deux utilisateurs avec le même mot de passe ont un hash unique en base', async () => {
  const u1 = await User.create({
    name: 'Alice',
    email: 'alice@beaussier.fr',
    password: 'samePassword123',
    role: 'student'
  });

  const u2 = await User.create({
    name: 'Bob',
    email: 'bob@beaussier.fr',
    password: 'samePassword123',
    role: 'student'
  });

  assert.notEqual(u1.password, 'samePassword123');
  assert.notEqual(u2.password, 'samePassword123');
  assert.notEqual(u1.password, u2.password);
  assert.equal(await u1.comparePassword('samePassword123'), true);
  assert.equal(await u2.comparePassword('samePassword123'), true);
});
