# Journal de suivi

## Équipe
- `@Lemincr` : Back-end, modèles Mongoose, CRUD, règles métier et intégration finale
- `@Antoninpampaloni` : Authentification, middlewares de droits et Back-office
- `@Justeunbrider83` : Front-end EJS / Bootstrap et espace étudiant

---

## Séance 1 (24/11/2026)
- Mise en place du dépôt Git et invitation des membres du groupe.
- Reprise de la base du TP `projet-mongo` (connexion Mongoose, configuration Express, modèle et CRUD `User`).
- Création des modèles Mongoose `Association`, `Event` et `Registration` avec leurs relations.
- Ajout des contrôleurs/routes CRUD (`Association`, `Event`, `Registration`) avec règles métier (anti-doublon et capacité maximale) et du script `src/seed.ts`.

## Séance 2 (02/12/2026)
- Mise en place de l'authentification par session (`express-session`, `connect-mongo`, `bcryptjs`) et des routes `/login`, `/register`, `/logout`.
- Création des middlewares d'autorisation (`requireAuth`, `requireRole`, `canManageAssociation`, `canManageEvent`).
- Développement complet du Back-office (`/backoffice` : tableau de bord, gestion des associations, gestion des événements, liste des inscrits) et ajout des premiers tests automatisés.

## Séance 3 (06/12/2026)
- Développement du Front-end public et de l'espace étudiant en EJS + Bootstrap :
  - Navbar dynamique et pied de page (`src/views/partials/`)
  - Vues d'authentification (`login.ejs`, `register.ejs`)
  - Accueil, liste et fiche détail des associations actives
  - Liste des événements avec recherche et filtres (catégorie, association)
  - Fiche événement avec jauge de places restantes, inscription et annulation
  - Espace « Mes inscriptions » (`/my-registrations`)
- Protection des routes CRUD API contre les écritures non autorisées.
- Vérification complète du build TypeScript et passage de tous les tests d'intégration.
