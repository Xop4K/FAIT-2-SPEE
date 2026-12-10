# FAIT 2 SPEE — Suivi Musculation

Application de suivi de musculation 100 % locale (stockage sur l'appareil, sans serveur ni compte requis) avec catalogue de 1 345 exercices, démonstrations animées, instructions en français, chronomètre de repos, historique détaillé et courbes de progression.

## Générer l'application mobile Android (APK 100 % hors-ligne)

Le projet est configuré avec **Capacitor Android** (`android/`) et un workflow automatique (`.github/workflows/android-apk.yml`) qui embarque **toutes les 1 324 images & GIFs** dans l'APK pour fonctionner **100 % sans connexion internet** :

### Méthode 1 : Télécharger l'APK directement depuis GitHub (recommandée)
1. Poussez vos modifications sur GitHub.
2. Ouvrez l'onglet **Actions** de votre dépôt GitHub.
3. Cliquez sur le dernier workflow **Générer APK Android (100% Hors-Ligne)** terminé en vert.
4. Tout en bas dans **Artifacts**, téléchargez **`FAIT2SPEE-offline-apk`**, dézippez-le et installez `app-debug.apk` sur votre téléphone Android.

### Méthode 2 : Compiler l'APK sur votre PC (VS Code / Android Studio)
```bash
npm install --legacy-peer-deps
npm run android:prepare
npm run cap:open
```
Puis dans Android Studio : **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

## Déploiement Web (GitHub Pages)

1. Ouvrez votre dépôt sur **GitHub** puis allez dans **Settings → Pages**.
2. Sous **Build and deployment → Source**, sélectionnez **GitHub Actions**.
3. Le site se met à jour automatiquement via `.github/workflows/deploy.yml`.

> **Confidentialité :** Aucune donnée personnelle ni historique d'entraînement n'est inclus dans le dépôt. Toutes vos données sont stockées localement sur votre appareil et peuvent être importées/exportées manuellement au format JSON ou CSV depuis l'application.
