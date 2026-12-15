/*
 * Base de données matérielle par défaut.
 *
 * ⚠️ Les consommations (W) sont des ESTIMATIONS de départ, pas des mesures.
 * La phase 2 de la spec prévoit des mesures réelles au wattmètre USB-C / D-Tap :
 * remplacez ces valeurs par vos mesures, ou utilisez la calibration empirique
 * dans l'application. Les champs marqués `estimate: true` sont à vérifier.
 *
 * Unités :
 *   - puissances en Watts (W)
 *   - eShot en Wattheures par déclenchement (Wh/photo)
 *   - capacités en mAh, tensions en V, courants en A
 */
(function (root) {
  'use strict';

  var DB = {
    version: 1,

    // ---------------------------------------------------------------- Boîtiers
    // pSleep  : veille (boîtier allumé, écran éteint)
    // pView   : visée écran/EVF (cadrage, réglages, tri photo)
    // pRec    : enregistrement vidéo de référence 1080p 25 fps 8-bit, sans IBIS
    // pIbis   : surcoût de la stabilisation capteur quand elle est active
    // eShot   : coût d'un déclenchement photo (hors visée)
    // maxRes  : résolution vidéo maximale du boîtier
    cameras: [
      { id: 'canon-r5', name: 'Canon EOS R5', battery: 'lp-e6nh',
        pSleep: 0.3, pView: 4.5, pRec: 6.0, pIbis: 0.8, eShot: 0.008, maxRes: '8K', estimate: true },
      { id: 'sony-a7siii', name: 'Sony A7S III', battery: 'np-fz100',
        pSleep: 0.3, pView: 4.0, pRec: 5.5, pIbis: 0.7, eShot: 0.007, maxRes: '4K', estimate: true },
      { id: 'pana-gh6', name: 'Panasonic Lumix GH6', battery: 'dmw-blk22',
        pSleep: 0.3, pView: 4.5, pRec: 7.0, pIbis: 0.8, eShot: 0.007, maxRes: '6K', estimate: true },
      { id: 'fuji-xh2s', name: 'Fujifilm X-H2S', battery: 'np-w235',
        pSleep: 0.3, pView: 4.5, pRec: 6.5, pIbis: 0.8, eShot: 0.007, maxRes: '6K', estimate: true },
      { id: 'bmpcc-6kpro', name: 'Blackmagic Pocket 6K Pro', battery: 'np-f970',
        pSleep: 2.0, pView: 12.0, pRec: 14.0, pIbis: 0, eShot: 0.02, maxRes: '6K', estimate: true },
      { id: 'sony-fx6', name: 'Sony FX6', battery: 'bp-u70',
        pSleep: 2.0, pView: 15.0, pRec: 18.0, pIbis: 0, eShot: 0.02, maxRes: '4K', estimate: true }
    ],

    // --------------------------------------------------------------- Batteries
    // maxA : courant de décharge max supporté (null = non pertinent / inconnu)
    batteries: [
      { id: 'lp-e6nh', name: 'Canon LP-E6NH', mAh: 2130, vNom: 7.2, maxA: null },
      { id: 'np-fz100', name: 'Sony NP-FZ100', mAh: 2280, vNom: 7.2, maxA: null },
      { id: 'dmw-blk22', name: 'Panasonic DMW-BLK22', mAh: 2200, vNom: 7.2, maxA: null },
      { id: 'np-w235', name: 'Fujifilm NP-W235', mAh: 2200, vNom: 7.2, maxA: null },
      { id: 'np-f970', name: 'Sony NP-F970 (type L)', mAh: 6600, vNom: 7.2, maxA: 6, estimate: true },
      { id: 'bp-u70', name: 'Sony BP-U70', mAh: 4400, vNom: 14.4, maxA: 6, estimate: true },
      { id: 'vmount-mini-50', name: 'V-Mount mini 50 Wh', mAh: 3400, vNom: 14.8, maxA: 10, estimate: true },
      { id: 'vmount-98', name: 'V-Mount 98 Wh', mAh: 6600, vNom: 14.8, maxA: 12, estimate: true },
      { id: 'vmount-150', name: 'V-Mount 150 Wh', mAh: 10200, vNom: 14.8, maxA: 15, estimate: true },
      { id: 'goldmount-150', name: 'Gold Mount 150 Wh', mAh: 10400, vNom: 14.4, maxA: 15, estimate: true }
    ],

    // ------------------------------------------------------------ Accessoires
    // watts : consommation moyenne quand le rig est sous tension
    accessories: [
      { id: 'mon5-1000', name: 'Moniteur 5" (1000 nits)', cat: 'Monitoring', watts: 7, estimate: true },
      { id: 'mon5-2000', name: 'Moniteur 5" haute lum. (2000 nits)', cat: 'Monitoring', watts: 11, estimate: true },
      { id: 'mon7-1000', name: 'Moniteur 7" (1000 nits)', cat: 'Monitoring', watts: 11, estimate: true },
      { id: 'mon7-2200', name: 'Moniteur 7" haute lum. (2200 nits)', cat: 'Monitoring', watts: 18, estimate: true },
      { id: 'evf-ext', name: 'Viseur électronique externe', cat: 'Monitoring', watts: 4, estimate: true },
      { id: 'tx-hf', name: 'Émetteur vidéo HF', cat: 'Transmission', watts: 6, estimate: true },
      { id: 'rx-hf', name: 'Récepteur vidéo HF', cat: 'Transmission', watts: 6, estimate: true },
      { id: 'power-zoom', name: 'Objectif Power Zoom', cat: 'Optique', watts: 1.5, estimate: true },
      { id: 'ois', name: 'Stabilisation optique (OIS)', cat: 'Optique', watts: 0.8, estimate: true },
      { id: 'rec-audio', name: 'Enregistreur audio externe', cat: 'Audio', watts: 3, estimate: true },
      { id: 'mic-48v', name: 'Micro alim. fantôme 48 V', cat: 'Audio', watts: 0.5, estimate: true },
      { id: 'ff-motor', name: 'Moteur follow focus HF', cat: 'Accessoires', watts: 5, estimate: true },
      { id: 'ff-hand', name: 'Poignée follow focus HF', cat: 'Accessoires', watts: 1.5, estimate: true },
      { id: 'mattebox-e', name: 'Matte-box électronique', cat: 'Accessoires', watts: 2, estimate: true }
    ],

    // ------------------------------------------------- Coefficients du modèle
    // Multiplicateurs appliqués à pRec (estimations, à calibrer).
    resolutionFactor: { '1080p': 1.0, '4K': 1.25, '6K': 1.45, '8K': 1.65 },
    fpsFactor: { '24': 1.0, '25': 1.0, '30': 1.03, '50': 1.12, '60': 1.15, '120': 1.35 },
    codecFactor: { '8bit-420': 1.0, '10bit-422': 1.05, 'raw': 1.15 },
    codecLabels: { '8bit-420': '4:2:0 8-bit', '10bit-422': '4:2:2 10-bit', 'raw': 'RAW interne' },

    // Photo (estimations) : surcoûts par déclenchement / en visée
    photo: {
      flashWhPerShot: 0.02,   // flash intégré
      reviewWhPerShot: 0.002, // prévisualisation LCD après chaque photo
      afcShotFactor: 1.2,     // AF-C : +20 % par déclenchement
      afcViewWatts: 0.5       // AF-C : moteur AF actif pendant la visée
    },

    // Coefficient thermique ktemp : points de la spec (−10 °C → 0,60 ; 0 °C → 0,80 ;
    // 15–25 °C → 1,0). Les points à −20 °C et au-delà de 25 °C sont des HYPOTHÈSES.
    tempCurve: [[-20, 0.45], [-10, 0.60], [0, 0.80], [15, 1.0], [25, 1.0], [40, 0.95]]
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = DB;
  else root.BATTERY_DB = DB;
})(typeof self !== 'undefined' ? self : this);
