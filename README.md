# 🔋 BattPlanner

*Calculateur de batteries pour tournage photo et vidéo.*

Outil web qui calcule **combien de batteries emporter** sur un tournage photo ou vidéo, à partir du matériel (boîtier, accessoires, batteries) et des conditions réelles (durées, réglages vidéo, température, usure, accès au secteur).

Application **100 % statique** : HTML, CSS et JavaScript sans dépendance ni étape de build. Les données restent dans le navigateur (`localStorage`), aucun serveur n'est nécessaire. Utilisable **hors-ligne** sur smartphone une fois ouverte (service worker), et installable comme une app.

## Fonctionnalités

| Spécification | Où dans l'app |
|---|---|
| Profils boîtiers (veille, visée, enregistrement, IBIS, résolution, fps, codec, photo) | Onglets *Tournage* et *Base matérielle* |
| Accessoires alimentés par le boîtier, une batterie centrale (V-Mount, Gold Mount…) ou leur propre batterie | Onglet *Matériel* |
| Capacité, tension, santé (SoH), température, rendement de conversion | *Réglages* et chaque bloc de tournage |
| Formules Étape 1 → 3 (Wh utiles, besoin, Nbat avec marge S et DoD max) | Onglet *Résultats* |
| Feuille de service en blocs successifs (matin, après-midi…) | Onglet *Tournage* |
| Simulateur de rotation et de charge sur secteur | Onglet *Rotation & colisage* |
| Calibration empirique (% restant en fin de journée) | Onglet *Calibration* |
| Contrôle du courant de décharge max (ex. 10 A V-Mount compacte) | *Résultats* et *Matériel* |
| Export de la liste de colisage et du planning de rotation | *Rotation & colisage* (copier, .md, impression) |
| Base matérielle extensible par l'utilisateur | *Base matérielle* (stockée avec le projet) |
| Phase 1 : script en ligne de commande | `node cli/calc.js` |

## Modèle de calcul

```
E_utile = (C_mAh × V_nom / 1000) × η_SoH × k_temp × η_conv
E_vidéo = Σ (P_rec × t_rec + P_visée × t_standby + P_veille × t_veille)
E_photo = N_photos × e_shot + P_visée × t_actif
N_bat   = ⌈ E_besoin × S / (E_utile × DoD_max) ⌉
```

Choix et hypothèses (à valider) :

- **Température par bloc** : comme elle peut changer dans la journée, `E_utile` est calculée pour chaque bloc et on additionne des « équivalents batterie » : `N = ⌈ S × Σ E_bloc / (E_utile(T_bloc) × DoD) ⌉`. Avec une seule température, c'est exactement la formule de la spec.
- **k_temp** : interpolation linéaire entre les points de la spec (−10 °C → 0,60 ; 0 °C → 0,80 ; 15–25 °C → 1,0). Les points à −20 °C (0,45) et 40 °C (0,95) sont des hypothèses.
- **Vidéo** : `P_rec = P_rec(1080p 25 fps 8-bit) × facteur résolution × facteur fps × facteur codec (+ IBIS)`. Les facteurs sont des estimations.
- **Consommations par défaut** : estimations, pas des mesures (la phase 2 de la spec prévoit des mesures au wattmètre). Remplacez-les dans *Base matérielle* ou calibrez.
- **Accessoires** : allumés pendant l'enregistrement et le cadrage, éteints en veille et à l'arrêt.
- **Rotation** : simulation minute par minute ; on change de batterie quand elle atteint le seuil de coupure, en prenant la plus chargée ; les batteries vides se rechargent pendant les blocs « accès secteur » (rendement de charge 85 %, fin de charge +15 %). Le nombre recommandé est le plus petit qui tient toute la journée.
- **Courant** : `I = P / (η_conv × V)`, avec une tension de fin de décharge à 85 % de `V_nom`.
- **Calibration** : énergie consommée = Σ (1 − %restant) × énergie utile ; l'écart avec la prévision est appliqué comme facteur multiplicatif au profil du boîtier.

## Utiliser

- **Sans rien installer** : ouvrir `index.html` dans un navigateur (ou `dist/battplanner.html`, version en un seul fichier).
- **Serveur local** (nécessaire pour le mode hors-ligne) : `npm start` puis <http://localhost:8000>.
- **Tests** : `npm test` (Node ≥ 18, aucun paquet à installer).
- **Ligne de commande** : `npm run calc` (projet d'exemple) ou `node cli/calc.js mon-projet.json` (projet exporté depuis l'app).
- **Version un fichier** : `npm run build:single` → `dist/battplanner.html`.

## Mettre en ligne gratuitement (accessible à tous)

Le plus simple, une fois le dépôt sur GitHub :

1. *Settings → Pages* du dépôt.
2. *Source* : `Deploy from a branch`, branche `main`, dossier `/ (root)`.
3. L'app est publiée sur `https://<utilisateur>.github.io/<dépôt>/` (dépôt public, ou plan GitHub qui autorise Pages sur un dépôt privé).

Alternatives équivalentes : Netlify, Cloudflare Pages ou Vercel (glisser-déposer le dossier, aucun build).

> À chaque mise en ligne, incrémentez `VERSION` dans `sw.js` pour que les téléphones récupèrent la nouvelle version.

## Structure

```
index.html            page unique
css/style.css         styles (thème sombre / clair, impression)
js/data.js            base matérielle par défaut + coefficients
js/engine.js          moteur de calcul (navigateur + Node)
js/example.js         projet d'exemple
js/app.js             interface
sw.js                 cache hors-ligne
manifest.webmanifest  installation comme application
cli/calc.js           calcul en ligne de commande (phase 1)
tests/                tests unitaires (node:test)
scripts/              génération de la version un fichier
```

Format des projets exportés : JSON (`format: "batterie-stock-projet"`), réimportable dans l'app et lisible par la CLI.

> Les clés de stockage du navigateur et l'identifiant de format des exports gardent l'ancien nom (`batterie-stock`) pour que les projets déjà enregistrés restent lisibles.
