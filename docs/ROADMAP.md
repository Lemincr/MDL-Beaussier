# Roadmap & Répartition des tâches

## Base commune (reprise du TP `projet-mongo`)
- [x] Initialisation du dépôt Git et config TypeScript / Express
- [x] Connexion MongoDB (`src/config/database.ts`)
- [x] Configuration Express + gestion des erreurs 404/500 (`src/app.ts`, `src/server.ts`)
- [x] Modèle `User` + CRUD API avec `express-validator` (`src/models/User.ts`, `src/controllers/userController.ts`, `src/routes/userRoutes.ts`)

---

## 1. Modèles Mongoose, CRUD Back-end & Règles métier
- [x] Créer le modèle `Association` (`src/models/Association.ts`) avec la relation vers `User` (responsable)
- [x] Créer le modèle `Event` (`src/models/Event.ts`) avec la relation vers `Association`
- [x] Créer le modèle `Registration` (`src/models/Registration.ts`) avec les relations vers `User` et `Event`
- [x] Implémenter les contrôleurs et routes CRUD pour `Association` et `Event` (avec filtres / recherche)
- [x] Implémenter le contrôleur et les routes pour `Registration` :
  - Vérifier qu'un étudiant n'est pas déjà inscrit à l'événement (empêcher la double inscription)
  - Vérifier le nombre de places restantes avant d'accepter l'inscription (`capacity`)
- [x] Script de seed (`src/seed.ts`) pour initialiser la base avec des comptes et événements de test

## 2. Authentification, Droits & Back-office
- [x] Session (`express-session` + `connect-mongo`) et hash du mot de passe (`bcryptjs`)
- [x] Routes et contrôleur d'auth (`/register`, `/login`, `/logout`)
- [x] Middlewares de sécurité (`src/middlewares/auth.ts`) :
  - `requireAuth` : vérifie que l'utilisateur est connecté
  - `requireRole` : vérifie si l'utilisateur est `admin` ou `manager`
  - `canManageAssociation` / `canManageEvent` : un `manager` ne gère que son association et ses événements
- [x] Vues et routes du Back-office (`src/views/backoffice/`) :
  - Tableau de bord avec statistiques
  - Gestion des associations (création, modification, activation/désactivation)
  - Gestion des événements (création, modification, suppression, publication)
  - Consultation de la liste des étudiants inscrits à un événement

## 3. Front-end Public & Espace Étudiant (EJS + Bootstrap)
- [x] Layout commun (`src/views/partials/header.ejs`, `src/views/partials/footer.ejs`) avec navbar dynamique selon connexion et rôle
- [x] Pages d'inscription et de connexion (`src/views/auth/login.ejs`, `src/views/auth/register.ejs`)
- [x] Page d'accueil, liste des associations actives et fiche association (`src/views/front/home.ejs`, `associations.ejs`, `associationDetail.ejs`)
- [x] Catalogue des événements avec recherche par mot-clé et filtres catégorie / association (`src/views/front/events.ejs`)
- [x] Fiche détaillée d'un événement avec places restantes et bouton d'inscription / annulation (`src/views/front/eventDetail.ejs`)
- [x] Page « Mes inscriptions » pour consulter ses inscriptions et en annuler une (`src/views/front/myRegistrations.ejs`)
- [x] Sécurisation des routes API d'écriture et tests d'intégration (`tests/`)
