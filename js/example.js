/*
 * Projet d'exemple chargé au premier lancement (inspiré de la phase 3 de la spec :
 * « Matin : 2 h interview 4K avec moniteur externe ; Après-midi : 1 h 30 plans de
 * coupe 120 fps en extérieur froid »).
 */
(function (root) {
  'use strict';
  var EXAMPLE = {
    format: 'batterie-stock-projet',
    version: 1,
    name: 'Exemple — interview + plans de coupe',
    settings: { soh: 90, safety: 1.2, dod: 0.93, etaConv: 0.92, chargeEff: 0.85, chargeTail: 1.15, vEndRatio: 0.85, startTime: '08:30' },
    chargers: {
      'lp-e6nh': { watts: 12, bays: 2 },
      'np-f970': { watts: 15, bays: 2 }
    },
    rigs: [
      {
        id: 'rig-a', name: 'Cam A', cameraId: 'canon-r5', cameraBattery: 'lp-e6nh',
        accessories: [
          { accId: 'mon5-1000', name: 'Moniteur 5" (1000 nits)', watts: 7, qty: 1, battery: 'np-f970' },
          { accId: 'ois', name: 'Stabilisation optique (OIS)', watts: 0.8, qty: 1, battery: 'lp-e6nh' }
        ]
      }
    ],
    blocks: [
      { id: 'blk-1', name: 'Matin — interview', mode: 'video', tRec: 2, tStandby: 1, tSleep: 0, tOff: 1, temp: 20, mains: true,
        res: '4K', fps: 25, codec: '10bit-422', ibis: false, shots: 0, flash: false, afc: false, review: false, rigIds: ['rig-a'] },
      { id: 'blk-2', name: 'Après-midi — plans de coupe 120 fps (extérieur)', mode: 'video', tRec: 1.5, tStandby: 1, tSleep: 0.5, tOff: 0, temp: 2, mains: false,
        res: '4K', fps: 120, codec: '10bit-422', ibis: true, shots: 0, flash: false, afc: false, review: false, rigIds: ['rig-a'] },
      { id: 'blk-3', name: 'Fin de journée — photos plateau', mode: 'photo', tRec: 0, tStandby: 0.75, tSleep: 0, tOff: 0, temp: 5, mains: false,
        res: '4K', fps: 25, codec: '10bit-422', ibis: true, shots: 300, flash: false, afc: true, review: true, rigIds: ['rig-a'] }
    ],
    calibration: {},
    custom: { cameras: [], batteries: [], accessories: [] }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = EXAMPLE;
  else root.BATTERY_EXAMPLE = EXAMPLE;
})(typeof self !== 'undefined' ? self : this);
