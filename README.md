# 🎰 Royal Velvet Casino — Multijoueur en ligne

## 🚀 Mise en ligne en 5 étapes (15 min)

---

### ÉTAPE 1 — Installer Node.js
👉 Aller sur https://nodejs.org et télécharger la version **LTS**
Installer normalement, redémarrer si demandé.

---

### ÉTAPE 2 — Créer un compte GitHub (si pas déjà fait)
👉 https://github.com/signup (gratuit)

---

### ÉTAPE 3 — Mettre le projet sur GitHub

1. Aller sur https://github.com/new
2. Nommer le repo : `royal-velvet-casino`
3. Laisser tout par défaut → cliquer **Create repository**
4. Ouvrir le terminal (Windows : touche Windows → taper `cmd` → Entrée)
5. Taper ces commandes **une par une** :

```bash
cd chemin/vers/ce/dossier
npm install
git init
git add .
git commit -m "Royal Velvet Casino multijoueur"
git branch -M main
git remote add origin https://github.com/VOTRE_PSEUDO/royal-velvet-casino.git
git push -u origin main
```
Remplacer `VOTRE_PSEUDO` par votre pseudo GitHub.

---

### ÉTAPE 4 — Déployer sur Railway

1. Aller sur https://railway.app
2. Se connecter avec GitHub
3. Cliquer **New Project** → **Deploy from GitHub repo**
4. Choisir `royal-velvet-casino`
5. Railway détecte automatiquement Node.js et lance le serveur ✅
6. Cliquer sur **Generate Domain** pour obtenir une URL publique

---

### ÉTAPE 5 — Jouer !

- Envoyer l'URL à vos amis
- Un joueur crée une table → partage le **code à 4 lettres**
- Les autres entrent ce code pour rejoindre
- L'hôte clique **Lancer la partie** quand tout le monde est là

---

## 🎮 Comment jouer

| Action | Description |
|--------|-------------|
| Créer une table | Vous devenez l'hôte, vous obtenez un code |
| Rejoindre | Entrer le code 4 lettres de l'hôte |
| Lancer | L'hôte clique "Lancer la partie" |
| Miser | Chacun place sa mise avec les jetons |
| Jouer | Tour par tour : Tirer / Rester / Doubler |

---

## 🔧 Lancer en local (test)

```bash
npm install
node server.js
```
Ouvrir http://localhost:3000

---

## 📁 Structure du projet

```
royal-velvet-online/
├── server.js          ← Serveur Node.js + logique de jeu
├── package.json
├── railway.json       ← Config déploiement Railway
└── public/
    ├── index.html     ← Interface multijoueur
    └── solo.html      ← Mode solo original
```
