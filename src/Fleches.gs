/**
 * Plumes et flèches de progression.
 *
 * Le barème par défaut reprend les Règlements généraux FFTA (édition février
 * 2023) : les plumes se tirent à 10 m sur un blason de 80 cm, en 3 volées de
 * 6 flèches, et leur score doit être réalisé plusieurs fois ; les flèches se
 * tirent en 6 volées de 6 flèches et demandent 280 points (davantage pour
 * l'arc à poulies à partir du bronze). Les dirigeants peuvent tout modifier :
 * le barème du club vit alors dans l'onglet « Barème flèches ».
 *
 * Un « passage » est noté par un dirigeant (onglet Score ▸ Passage de flèche)
 * et rangé dans l'onglet « Passages de flèches », même pour un débutant qui
 * n'a pas encore de compte. L'« Entraînement flèche » d'un archer seul est une
 * partie ordinaire : il l'encourage, il ne valide rien.
 */

/** [code, type, niveau, arme, distance, blason, volées, flèches par volée, score, nombre de fois] */
const BAREME_FLECHES_DEFAUT = [
  ['PLUME-BLANCHE', 'Plume', 'Blanche', '', 10, '80 cm', 3, 6, 100, 1],
  ['PLUME-NOIRE', 'Plume', 'Noire', '', 10, '80 cm', 3, 6, 110, 2],
  ['PLUME-BLEUE', 'Plume', 'Bleue', '', 10, '80 cm', 3, 6, 120, 3],
  ['PLUME-ROUGE', 'Plume', 'Rouge', '', 10, '80 cm', 3, 6, 130, 4],
  ['PLUME-JAUNE', 'Plume', 'Jaune', '', 10, '80 cm', 3, 6, 140, 5],
  ['FLECHE-BLANCHE', 'Flèche', 'Blanche', '', 10, '80 cm', 6, 6, 280, 1],
  ['FLECHE-NOIRE', 'Flèche', 'Noire', '', 15, '80 cm', 6, 6, 280, 1],
  ['FLECHE-BLEUE', 'Flèche', 'Bleue', '', 20, '80 cm', 6, 6, 280, 1],
  ['FLECHE-ROUGE', 'Flèche', 'Rouge', '', 25, '80 cm', 6, 6, 280, 1],
  ['FLECHE-JAUNE', 'Flèche', 'Jaune', '', 30, '80 cm', 6, 6, 280, 1],
  ['FLECHE-BRONZE', 'Flèche', 'Bronze', '', 40, '80 cm', 6, 6, 280, 1],
  ['FLECHE-ARGENT', 'Flèche', 'Argent', '', 60, '122 cm', 6, 6, 280, 1],
  ['FLECHE-OR', 'Flèche', 'Or', '', 70, '122 cm', 6, 6, 280, 1],
  ['FLECHE-BRONZE-POULIES', 'Flèche', 'Bronze', 'Arc à poulies', 40, '80 cm', 6, 6, 310, 1],
  ['FLECHE-ARGENT-POULIES', 'Flèche', 'Argent', 'Arc à poulies', 50, '80 cm', 6, 6, 310, 1],
  ['FLECHE-OR-POULIES', 'Flèche', 'Or', 'Arc à poulies', 50, '80 cm', 6, 6, 330, 1],
];

const TYPES_NIVEAU = ['Plume', 'Flèche'];

/** Code de la discipline « Entraînement flèche » et contexte d'un passage. */
const DISCIPLINE_FLECHE = 'FLECHE';
const CONTEXTE_PASSAGE = 'Passage de flèche';

function libelleNiveau_(n) {
  return n.type + ' ' + String(n.niveau || '').toLowerCase() +
    (n.arme ? ' (' + String(n.arme).toLowerCase() + ')' : '');
}

function niveauDepuisLigne_(t) {
  const n = {
    code: String(t[0] || '').trim().toUpperCase(),
    type: TYPES_NIVEAU.indexOf(String(t[1])) !== -1 ? String(t[1]) : 'Flèche',
    niveau: String(t[2] || '').trim(),
    arme: String(t[3] || '').trim(),
    distance: toNumber_(t[4]),
    blason: String(t[5] || '80 cm'),
    volees: Math.max(1, Math.round(toNumber_(t[6]) || 6)),
    parVolee: Math.max(1, Math.round(toNumber_(t[7]) || 6)),
    seuil: Math.max(0, Math.round(toNumber_(t[8]))),
    fois: Math.max(1, Math.round(toNumber_(t[9]) || 1)),
    actif: t[10] === undefined ? true : !/^(non|false|0)$/i.test(String(t[10]).trim()),
  };
  n.requis = n.volees * n.parVolee;
  n.libelle = libelleNiveau_(n);
  return n;
}

/** Barème du club : l'onglet s'il est rempli, sinon celui de la FFTA. */
function bareme_() {
  if (ongletPresent_(SHEETS.BAREME)) {
    const lignes = readTable_(SHEETS.BAREME).filter(function (r) { return String(r['Code'] || '').trim(); });
    if (lignes.length) {
      return lignes.map(function (r) {
        return niveauDepuisLigne_(COL_BAREME.map(function (c) { return r[c]; }));
      });
    }
  }
  return BAREME_FLECHES_DEFAUT.map(niveauDepuisLigne_);
}

function niveauParCode_(code, bareme) {
  const c = String(code || '').toUpperCase();
  return (bareme || bareme_()).filter(function (n) { return n.code === c; })[0] || null;
}

/** Le score est-il suffisant, sur le nombre de flèches demandé ? */
function scoreSuffisant_(niveau, score, nbFleches) {
  return !!niveau && Number(nbFleches) >= niveau.requis && Number(score) >= niveau.seuil;
}

function apiBaremeFleches(jeton) {
  const ctx = contexte_(jeton);
  return {
    ok: true,
    bareme: bareme_(),
    personnalise: ongletPresent_(SHEETS.BAREME) && readTable_(SHEETS.BAREME).length > 0,
    modifiable: ctx.estEncadrant,
  };
}

/**
 * Remplace le barème du club. `lignes` vide ou `defaut` : retour au barème FFTA.
 * Réservé aux dirigeants et à l'administrateur.
 */
function apiEnregistrerBareme(jeton, lignes, defaut) {
  const ctx = contexte_(jeton);
  if (!ctx.estEncadrant) return { ok: false, message: 'Barème réservé aux dirigeants.' };

  const source = defaut ? BAREME_FLECHES_DEFAUT : (lignes || []).map(function (l) {
    return [l.code, l.type, l.niveau, l.arme, l.distance, l.blason, l.volees, l.parVolee,
      l.seuil, l.fois, l.actif === false ? 'NON' : 'OUI'];
  });
  const niveaux = source.map(niveauDepuisLigne_);
  const codes = {};
  for (let i = 0; i < niveaux.length; i++) {
    const n = niveaux[i];
    if (!n.niveau) return { ok: false, message: 'Ligne ' + (i + 1) + ' : indiquez le nom du niveau.' };
    if (!n.code) n.code = (n.type === 'Plume' ? 'PLUME-' : 'FLECHE-') + sansAccent_(n.niveau).toUpperCase() +
      (n.arme ? '-' + sansAccent_(n.arme).toUpperCase().replace(/[^A-Z]+/g, '') : '');
    if (codes[n.code]) return { ok: false, message: 'Deux lignes portent le même niveau : ' + n.libelle + '.' };
    codes[n.code] = true;
    if (!(n.distance > 0)) return { ok: false, message: n.libelle + ' : indiquez la distance.' };
    if (BLASONS.indexOf(n.blason) === -1) return { ok: false, message: n.libelle + ' : blason inconnu.' };
    if (n.seuil > n.requis * POINTS_MAX_FLECHE) {
      return { ok: false, message: n.libelle + ' : ' + n.seuil + ' points impossibles en ' + n.requis + ' flèches.' };
    }
  }

  const sh = creerOnglet_(SHEETS.BAREME, COL_BAREME);
  const entetes = headers_(SHEETS.BAREME);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, entetes.length).clearContent();
  if (niveaux.length) {
    sh.getRange(2, 1, niveaux.length, entetes.length).setValues(niveaux.map(function (n) {
      const valeurs = {
        'Code': n.code, 'Type': n.type, 'Niveau': n.niveau, 'Arme': n.arme, 'Distance': n.distance,
        'Blason': n.blason, 'Nb volées': n.volees, 'Flèches par volée': n.parVolee,
        'Score à réaliser': n.seuil, 'Nombre de fois': n.fois, 'Actif': n.actif ? 'OUI' : 'NON',
      };
      return entetes.map(function (h) { return valeurs[h] === undefined ? '' : valeurs[h]; });
    }));
  }
  oublierTables_(SHEETS.BAREME);
  log_('bareme_fleches', { niveaux: niveaux.length, defaut: !!defaut }, ctx.id);
  return {
    ok: true, bareme: bareme_(),
    message: defaut ? 'Barème FFTA rétabli.' : 'Barème enregistré (' + niveaux.length + ' niveaux).',
  };
}

function sansAccent_(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '');
}

/* ------------------------------------------------------------------ */
/* Passages                                                             */
/* ------------------------------------------------------------------ */

function passages_() {
  if (!ongletPresent_(SHEETS.PASSAGES)) return [];
  return readTable_(SHEETS.PASSAGES).map(function (r) {
    return {
      id: String(r['ID'] || ''),
      date: isoDate_(r['Date']),
      code: String(r['Code'] || '').toUpperCase(),
      niveau: String(r['Niveau'] || ''),
      adherentId: String(r['AdhérentID'] || ''),
      archer: String(r['Archer'] || ''),
      distance: toNumber_(r['Distance']),
      blason: String(r['Blason'] || ''),
      nbFleches: toNumber_(r['Nb flèches']),
      score: toNumber_(r['Score']),
      seuil: toNumber_(r['Score à réaliser']),
      reussi: /^oui$/i.test(String(r['Réussi'] || '')),
      scoreId: String(r['Score ID'] || ''),
      seance: String(r['Séance'] || ''),
      validePar: String(r['Validé par'] || ''),
      // Colonne absente ou vide (passages notés avant l'option) : officiel.
      officiel: !/^non$/i.test(String(r['Officiel'] || '').trim()),
      manuel: /^oui$/i.test(String(r['Manuel'] || '').trim()),
    };
  });
}

/** Même personne : son identifiant d'inscrit, ou son nom pour un débutant sans compte. */
function memePersonne_(p, adherentId, nom) {
  if (adherentId) return p.adherentId === String(adherentId);
  return !p.adherentId && String(p.archer).trim().toLowerCase() === String(nom || '').trim().toLowerCase();
}

/**
 * Niveaux d'une personne. Une flèche est obtenue par un passage officiel
 * réussi à ce niveau ; un passage d'entraînement ne valide jamais rien. Une plume l'est quand son score a été réalisé le nombre de fois
 * demandé, lors de passages de plume : un même score compte pour toutes les
 * plumes qu'il dépasse (127 points valent pour la blanche, la noire et la bleue).
 * `entrainements` : parties « Entraînement flèche » de l'archer, pour
 * afficher son meilleur score à chaque niveau.
 */
function niveauxPersonne_(bareme, passages, entrainements) {
  const parCode = {};
  bareme.forEach(function (n) { parCode[n.code] = n; });
  return bareme.filter(function (n) { return n.actif; }).map(function (n) {
    // Niveau déjà acquis, saisi à la main : obtenu d'emblée, même pour une
    // plume qui demande plusieurs scores.
    const manuel = passages.filter(function (p) { return p.manuel && p.code === n.code; })[0] || null;
    let retenus;
    if (n.type === 'Plume') {
      retenus = passages.filter(function (p) {
        if (p.officiel === false || p.manuel) return false;
        const origine = parCode[p.code];
        const plume = origine ? origine.type === 'Plume' : /^PLUME/.test(p.code);
        return plume && p.nbFleches >= n.requis && p.score >= n.seuil;
      });
    } else {
      retenus = passages.filter(function (p) {
        return p.code === n.code && p.reussi && p.officiel !== false && !p.manuel;
      });
    }
    retenus.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    const essais = passages.filter(function (p) { return p.code === n.code && !p.manuel; });
    const entr = (entrainements || []).filter(function (s) { return s.niveau === n.code; });
    const meilleur = entr.reduce(function (b, s) { return !b || s.score > b.score ? s : b; }, null);
    const parPassages = retenus.length >= n.fois;
    return Object.assign({}, n, {
      obtenue: parPassages || !!manuel,
      reussites: manuel ? n.fois : Math.min(retenus.length, n.fois),
      le: parPassages ? retenus[n.fois - 1].date : (manuel ? manuel.date : ''),
      manuel: manuel ? { id: manuel.id, date: manuel.date, score: manuel.score || null } : null,
      passages: essais.length,
      meilleurPassage: essais.reduce(function (b, p) { return Math.max(b, p.score); }, 0) || null,
      entrainements: entr.length,
      meilleurEntrainement: meilleur ? { score: meilleur.score, date: meilleur.date, nbFleches: meilleur.nbFleches } : null,
    });
  });
}

/** Prochain niveau à viser, pour chaque type, selon l'arme de l'archer. */
function prochainsNiveaux_(niveaux, arme) {
  const out = {};
  TYPES_NIVEAU.forEach(function (type) {
    const liste = niveaux.filter(function (n) {
      if (n.type !== type) return false;
      // Une ligne propre à une arme remplace la ligne générale du même niveau.
      if (n.arme) return n.arme === arme;
      return !niveaux.some(function (m) {
        return m.type === type && m.niveau === n.niveau && m.arme && m.arme === arme;
      });
    });
    const suivant = liste.filter(function (n) { return !n.obtenue; })[0];
    out[type] = suivant ? suivant.code : '';
  });
  return out;
}

/** Plumes et flèches d'un archer, avec son meilleur entraînement à chaque niveau. */
function apiMesFleches(jeton, adherentId) {
  const ctx = contexte_(jeton);
  const id = String(adherentId || ctx.id);
  if (id !== ctx.id && !ctx.voitScores && !ctx.estEncadrant) {
    return { ok: false, message: 'Vous ne voyez que vos propres flèches.' };
  }
  const archer = trouverAdherentParId_(id);
  if (!archer) return { ok: false, message: 'Archer introuvable.' };
  const bareme = bareme_();
  const passages = passages_().filter(function (p) { return memePersonne_(p, id); });
  const entrainements = readTable_(SHEETS.SCORES)
    .filter(function (r) { return String(r['AdhérentID']) === id && String(r['Niveau'] || ''); })
    .map(serialiserScore_);
  const niveaux = niveauxPersonne_(bareme, passages, entrainements);
  return {
    ok: true,
    archer: archer['Prénom'] + ' ' + archer['Nom'],
    arme: String(archer['Arme'] || ''),
    niveaux: niveaux,
    prochains: prochainsNiveaux_(niveaux, String(archer['Arme'] || '')),
  };
}

/**
 * Historique des passages pour les dirigeants : chaque passage, et pour
 * chaque personne (inscrite ou non) les plumes et flèches obtenues.
 */
function apiHistoriquePassages(jeton) {
  const ctx = contexte_(jeton);
  if (!ctx.estEncadrant) return { ok: false, message: 'Historique réservé aux dirigeants.' };
  const bareme = bareme_();
  const tous = passages_();
  tous.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });

  const personnes = {};
  tous.forEach(function (p) {
    const cle = p.adherentId || 'nom:' + p.archer.trim().toLowerCase();
    if (!personnes[cle]) personnes[cle] = { adherentId: p.adherentId, nom: p.archer, passages: [] };
    personnes[cle].passages.push(p);
  });
  const resume = Object.keys(personnes).map(function (k) {
    const pers = personnes[k];
    const obtenus = niveauxPersonne_(bareme, pers.passages, []).filter(function (n) { return n.obtenue; });
    return {
      adherentId: pers.adherentId, nom: pers.nom, libre: !pers.adherentId,
      passages: pers.passages.length, dernier: pers.passages[0].date,
      obtenus: obtenus.map(function (n) { return { code: n.code, type: n.type, niveau: n.niveau, libelle: n.libelle, le: n.le }; }),
    };
  }).sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });

  return { ok: true, passages: tous.slice(0, 200), personnes: resume, total: tous.length };
}

/**
 * Niveaux obtenus par chaque inscrit : { adherentId: [codes] }, dans l'ordre
 * du barème. Sert aux pastilles posées à côté des noms.
 */
function niveauxClub_() {
  if (!ongletPresent_(SHEETS.PASSAGES)) return {};
  const onglets = [SHEETS.PASSAGES, SHEETS.BAREME];
  return memoCalcul_('niveauxClub', onglets, function () {
    const bareme = bareme_();
    const parArcher = {};
    passages_().forEach(function (p) {
      if (!p.adherentId) return;
      (parArcher[p.adherentId] = parArcher[p.adherentId] || []).push(p);
    });
    const out = {};
    Object.keys(parArcher).forEach(function (id) {
      const obtenus = niveauxPersonne_(bareme, parArcher[id], [])
        .filter(function (n) { return n.obtenue; })
        .map(function (n) { return n.code; });
      if (obtenus.length) out[id] = obtenus;
    });
    return out;
  });
}

function apiNiveauxClub(jeton) {
  contexte_(jeton);
  return { ok: true, niveaux: niveauxClub_() };
}

/**
 * Niveaux déjà acquis d'un archer (avant l'application, ou passés ailleurs),
 * saisis par un dirigeant dans sa fiche. `lignes` : [{ code, date, score }]
 * — la liste complète : un niveau absent de la liste perd sa saisie manuelle
 * (ses vrais passages restent). Le score est facultatif.
 */
function apiEnregistrerNiveauxManuels(jeton, adherentId, lignes) {
  const ctx = contexte_(jeton);
  if (!ctx.estEncadrant) return { ok: false, message: 'Réservé aux dirigeants et à l’administrateur.' };
  const archer = trouverAdherentParId_(adherentId);
  if (!archer) return { ok: false, message: 'Archer introuvable.' };
  const bareme = bareme_();
  const voulus = {};
  for (let i = 0; i < (lignes || []).length; i++) {
    const l = lignes[i];
    const n = niveauParCode_(l.code, bareme);
    if (!n) return { ok: false, message: 'Niveau inconnu : ' + l.code + '.' };
    const score = l.score === '' || l.score === null || l.score === undefined ? '' : Math.round(toNumber_(l.score));
    if (score !== '' && (score < 0 || score > n.requis * POINTS_MAX_FLECHE)) {
      return { ok: false, message: n.libelle + ' : score impossible (' + score + ').' };
    }
    voulus[n.code] = { niveau: n, date: parseDate_(l.date) || null, score: score };
  }

  if (!ongletPresent_(SHEETS.PASSAGES) || headers_(SHEETS.PASSAGES).indexOf('Manuel') === -1) {
    creerOnglet_(SHEETS.PASSAGES, COL_PASSAGES);
  }
  const verrou = LockService.getScriptLock();
  try { verrou.waitLock(15000); } catch (e) { return { ok: false, message: 'Serveur occupé, réessayez.' }; }
  try {
    oublierTables_(SHEETS.PASSAGES);
    const existants = readTable_(SHEETS.PASSAGES).filter(function (r) {
      return String(r['AdhérentID']) === String(adherentId) && /^oui$/i.test(String(r['Manuel'] || ''));
    });
    const nom = archer['Prénom'] + ' ' + archer['Nom'];
    const ligne = function (v) {
      const n = v.niveau;
      return {
        // Sans date connue, la case reste vide : on n'invente pas « aujourd'hui ».
        'Date': v.date || '', 'Code': n.code, 'Niveau': n.libelle, 'AdhérentID': String(adherentId),
        'Archer': nom, 'Distance': n.distance, 'Blason': n.blason, 'Nb flèches': v.score === '' ? '' : n.requis,
        'Score': v.score, 'Score à réaliser': n.seuil, 'Réussi': 'OUI', 'Séance': 'Niveau déjà acquis',
        'Validé par': ctx.nom, 'Officiel': 'OUI', 'Manuel': 'OUI',
      };
    };
    // Mises à jour en place, puis suppressions du bas vers le haut (les
    // numéros de ligne restent justes), puis ajouts.
    const aSupprimer = [];
    existants.forEach(function (r) {
      const code = String(r['Code'] || '').toUpperCase();
      if (voulus[code] && !voulus[code].fait) {
        updateObject_(SHEETS.PASSAGES, r._row, ligne(voulus[code]));
        voulus[code].fait = true;
      } else {
        aSupprimer.push(r._row);
      }
    });
    aSupprimer.sort(function (a, b) { return b - a; }).forEach(function (row) { deleteRow_(SHEETS.PASSAGES, row); });
    let ajouts = 0;
    Object.keys(voulus).forEach(function (code) {
      if (voulus[code].fait) return;
      appendObject_(SHEETS.PASSAGES, Object.assign({ 'ID': uid_('PAS'), 'Créé le': now_() }, ligne(voulus[code])));
      ajouts++;
    });
    log_('niveaux_manuels', { archer: adherentId, niveaux: Object.keys(voulus).length }, ctx.id);
  } finally {
    verrou.releaseLock();
  }
  const r = apiMesFleches(jeton, adherentId);
  r.niveauxClub = niveauxClub_();
  r.message = 'Niveaux de ' + archer['Prénom'] + ' enregistrés.';
  return r;
}

/** Supprime un passage noté par erreur (la partie de l'inscrit reste dans ses scores). */
function apiSupprimerPassage(jeton, id) {
  const ctx = contexte_(jeton);
  if (!ctx.estEncadrant) return { ok: false, message: 'Réservé aux dirigeants.' };
  if (!ongletPresent_(SHEETS.PASSAGES)) return { ok: false, message: 'Passage introuvable.' };
  const r = readTable_(SHEETS.PASSAGES).filter(function (x) { return String(x['ID']) === String(id); })[0];
  if (!r) return { ok: false, message: 'Passage introuvable.' };
  deleteRow_(SHEETS.PASSAGES, r._row);
  log_('passage_supprime', { id: id }, ctx.id);
  return { ok: true, message: 'Passage supprimé.' };
}

/**
 * Passage noté sur un seul téléphone, sans direct : même enregistrement que
 * la clôture d'un passage en direct. `data` : réglages de la partie et
 * `archers` [{ id, nom, libre, niveau, fleches, impacts }].
 */
function apiEnregistrerPassage(jeton, data) {
  const ctx = contexte_(jeton);
  if (!ctx.estEncadrant) return { ok: false, message: 'Le passage de flèche est réservé aux dirigeants.' };
  const d = data || {};
  const niveaux = {};
  const cartes = {};
  const participants = (d.archers || []).map(function (a) {
    const id = a.libre ? 'LIBRE-' + String(a.id).replace(/^LIBRE-/, '') : String(a.id);
    if (a.niveau) niveaux[id] = String(a.niveau).toUpperCase();
    cartes[id] = { fleches: a.fleches || [], impacts: a.impacts || [] };
    return { id: id, nom: String(a.nom || '').trim(), libre: !!a.libre };
  }).filter(function (p) { return p.nom; });
  if (!participants.length) return { ok: false, message: 'Ajoutez au moins un archer.' };
  const reglages = Object.assign({}, d, { niveaux: Object.assign({}, d.niveaux || {}, niveaux) });
  delete reglages.archers;
  const r = enregistrerPassage_(ctx, {
    reglages: reglages, participants: participants, cartes: cartes,
    seance: d.seance || '', date: d.date || '',
  });
  if (r.ok) cloreBrouillon_(ctx, d.brouillonId);
  return r;
}

/**
 * Clôture d'un passage de flèche (en direct ou sur un seul téléphone) : la
 * partie de chaque inscrit rejoint ses scores (« Entraînement flèche »), et
 * chaque participant, inscrit ou non, reçoit une ligne de passage. Chaque
 * archer passe le niveau qui lui est affecté (`reglages.niveaux`), à défaut
 * celui du passage.
 */
function enregistrerPassage_(ctx, c) {
  const r = c.reglages || {};
  const p = r.passage || {};
  const bareme = bareme_();
  const parDefaut = p.code || r.niveau || '';
  const niveauDe = function (id) {
    return niveauParCode_((r.niveaux || {})[id] || parDefaut, bareme);
  };
  if (!c.participants.some(function (part) { return niveauDe(part.id); })) {
    return { ok: false, message: 'Choisissez la plume ou la flèche de chaque archer.' };
  }

  if (!ongletPresent_(SHEETS.PASSAGES) || headers_(SHEETS.PASSAGES).indexOf('Manuel') === -1) {
    creerOnglet_(SHEETS.PASSAGES, COL_PASSAGES);
  }
  // Un passage « entraînement » se note comme un vrai, mais ne valide rien.
  const officiel = p.officiel !== false;
  const date = r.date || c.date || isoDate_(now_());
  const seance = c.seance || r.seance || ((officiel ? 'Passage de flèche du ' : 'Entraînement au passage du ') + date);

  const resultats = [];
  const echecs = [];
  c.participants.forEach(function (part) {
    const niveau = niveauDe(part.id);
    const carte = c.cartes[part.id] || {};
    const fleches = [];
    const impacts = [];
    (carte.fleches || []).forEach(function (v, i) {
      if (v === undefined || v === null) return;
      fleches.push(v);
      impacts.push((carte.impacts || [])[i] || null);
    });
    if (!fleches.length) return;
    if (!niveau) { echecs.push(part.nom + ' : niveau non choisi'); return; }

    let scoreId = '';
    let score = fleches.reduce(function (t, v) { return t + Number(v || 0); }, 0);
    if (!part.libre) {
      const e = enregistrerScore_(ctx, {
        adherentId: part.id, fleches: fleches, impacts: impacts, date: date, seance: seance,
        contexte: officiel ? CONTEXTE_PASSAGE : 'Entraînement', discipline: r.discipline || 'Entraînement flèche',
        distance: niveau.distance, blason: niveau.blason, volees: niveau.volees, parVolee: niveau.parVolee,
        lieu: r.lieu, niveau: niveau.code,
      });
      if (!e.ok) { echecs.push(part.nom + ' : ' + e.message); return; }
      scoreId = e.id;
      score = e.score;
    }
    const reussi = scoreSuffisant_(niveau, score, fleches.length);
    appendObject_(SHEETS.PASSAGES, {
      'ID': uid_('PAS'),
      'Date': parseDate_(date) || now_(),
      'Code': niveau.code,
      'Niveau': niveau.libelle,
      'AdhérentID': part.libre ? '' : part.id,
      'Archer': part.nom,
      'Distance': niveau.distance,
      'Blason': niveau.blason,
      'Nb flèches': fleches.length,
      'Score': score,
      'Score à réaliser': niveau.seuil,
      'Réussi': reussi ? 'OUI' : 'NON',
      'Score ID': scoreId,
      'Séance': seance,
      'Validé par': ctx.nom,
      'Créé le': now_(),
      'Officiel': officiel ? 'OUI' : 'NON',
    });
    resultats.push({
      archer: part.nom, libre: !!part.libre, score: score, max: fleches.length * POINTS_MAX_FLECHE,
      nbFleches: fleches.length, moyenne: Math.round((score / fleches.length) * 100) / 100,
      reussi: reussi, manque: Math.max(0, niveau.seuil - score),
      incomplet: fleches.length < niveau.requis,
      niveau: { code: niveau.code, type: niveau.type, niveau: niveau.niveau, libelle: niveau.libelle,
        seuil: niveau.seuil, requis: niveau.requis, fois: niveau.fois },
    });
  });

  if (!resultats.length) {
    return { ok: false, message: 'Aucun passage enregistré. ' + echecs.join(' ') };
  }
  // Rangés par niveau (ordre du barème), puis par score.
  const ordre = bareme.map(function (n) { return n.code; });
  resultats.sort(function (a, b) {
    return (ordre.indexOf(a.niveau.code) - ordre.indexOf(b.niveau.code)) || (b.score - a.score);
  });
  log_('passage_enregistre', { archers: resultats.length, officiel: officiel }, ctx.id);
  const reussis = resultats.filter(function (x) { return x.reussi; }).length;
  return {
    ok: true, passage: true, officiel: officiel, classement: resultats, echecs: echecs,
    niveau: resultats[0].niveau,
    niveauxClub: niveauxClub_(),
    message: (officiel ? '' : 'Passage d’entraînement : ') + reussis + (officiel ? ' réussite' : ' score atteint') +
      (reussis > 1 ? 's' : '') + ' sur ' + resultats.length + ' archer' + (resultats.length > 1 ? 's' : '') + '.',
  };
}
