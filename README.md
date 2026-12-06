# MDL-Beaussier

Application web de gestion de la vie associative et des événements de l'école (Projet fil-rouge — Développement Web).

## Stack technique

- **Back-end** : TypeScript, Node.js, Express
- **Base de données** : MongoDB, Mongoose
- **Front-end & Vues** : EJS, Bootstrap 5, CSS
- **Sécurité & Sessions** : `express-session`, `connect-mongo`, `bcryptjs`, `express-validator`

## Installation et lancement

1. Installer les dépendances :
```bash
npm install
```

2. Configurer les variables d'environnement (optionnel en local, des valeurs par défaut sont prévues) :
```bash
cp .env.example .env
```
Par défaut, la base utilisée est `mongodb://127.0.0.1:27017/mdl_beaussier` sur le port `3000`.

3. Initialiser la base avec les données de démonstration :
```bash
npm run seed
```

4. Démarrer le serveur en mode développement :
```bash
npm run dev
```
Puis ouvrir `http://localhost:3000`.

## Comptes de test (créés par `npm run seed`)

Tous les comptes utilisent le mot de passe : `password123`

| Rôle | Email | Accès |
| :--- | :--- | :--- |
| Administrateur (`admin`) | `admin@beaussier.fr` | Front public + Back-office complet |
| Responsable BDE (`manager`) | `bde@beaussier.fr` | Front public + Back-office limité au BDE |
| Responsable BDS (`manager`) | `bds@beaussier.fr` | Front public + Back-office limité au BDS |
| Étudiant (`student`) | `emma@beaussier.fr` | Front public + inscription aux événements |
| Étudiant (`student`) | `hugo@beaussier.fr` | Front public + inscription aux événements |

## Scripts disponibles

- `npm run dev` : serveur de développement (`nodemon src/server.ts`)
- `npm run seed` : réinitialise et remplit la base MongoDB avec des données d'exemple
- `npm run typecheck` : vérifie le typage TypeScript (`tsc --noEmit`)
- `npm run build` : compile le projet dans `dist/`
- `npm start` : lance la version compilée (`node dist/server.js`)
- `npm test` : lance les tests d'intégration (authentification, droits, back-office, front-end)

## Structure MVC du projet

```text
src/
  config/         # Connexion MongoDB
  models/         # Schémas Mongoose (User, Association, Event, Registration)
  controllers/    # Contrôleurs Front, Auth, Back-office et API CRUD
  routes/         # Routes Express et validations
  middlewares/    # Authentification et contrôle des droits par rôle
  types/          # Typage de la session Express
  utils/          # Fonctions utilitaires HTTP
  views/
    partials/     # Header (navbar dynamique) et footer du front public
    auth/         # Formulaires de connexion et d'inscription
    front/        # Accueil, associations, événements, détail et mes inscriptions
    backoffice/   # Interface d'administration (dashboard, associations, événements, inscrits)
  app.ts          # Configuration Express
  server.ts       # Point d'entrée
  seed.ts         # Données de test
public/
  css/            # Feuille de style complémentaire
docs/             # Cahier des charges, roadmap et journal de suivi
tests/            # Tests automatisés
```
