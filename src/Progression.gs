/**
 * Progression d'un archer : records par discipline, moyennes, tendance,
 * courbe d'évolution et liste des cartons.
 */

/**
 * Synthèse complète pour la page « Progression ».
 * Renvoie les records par discipline, les séries chronologiques et les cartons.
 */
function calculerProgression_(adherentId) {
  if (!trouverAdherentParId_(adherentId)) return null;
  return memoCalcul_('progression|' + adherentId, [SHEETS.SCORES], function () {
    return calculerProgressionSansCache_(adherentId);
  });
}

function calculerProgressionSansCache_(adherentId) {

  const scores = readTable_(SHEETS.SCORES)
    .filter(function (r) { return String(r['AdhérentID']) === String(adherentId); })
    .map(serialiserScore_)
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });

  const parDiscipline = {};
  scores.forEach(function (s) {
    const d = s.discipline || '—';
    if (!parDiscipline[d]) {
      parDiscipline[d] = {
        discipline: d, nb: 0, meilleur: 0, meilleurMax: 0, meilleurDate: '',
        meilleureMoyenne: 0, sommePoints: 0, sommeFleches: 0, serie: [],
      };
    }
    const e = parDiscipline[d];
    e.nb++;
    e.sommePoints += s.score;
    e.sommeFleches += s.nbFleches;
    e.serie.push({
      date: s.date, score: s.score, max: s.max, moyenne: s.moyenne,
      pct: s.pourcentage, distance: s.distance,
    });
    if (s.moyenne > e.meilleureMoyenne) {
      e.meilleur = s.score;
      e.meilleurMax = s.max;
      e.meilleurDate = s.date;
      e.meilleureMoyenne = s.moyenne;
    }
  });

  const disciplines = Object.keys(parDiscipline).map(function (k) {
    const e = parDiscipline[k];
    e.moyenne = e.sommeFleches ? Math.round((e.sommePoints / e.sommeFleches) * 100) / 100 : 0;
    delete e.sommePoints;
    delete e.sommeFleches;

    // Tendance, en points par flèche : 5 dernières sorties contre les 5 d'avant.
    const serie = e.serie;
    const n = serie.length;
    if (n >= 4) {
      const recent = serie.slice(Math.max(0, n - 5));
      const avant = serie.slice(Math.max(0, n - 10), Math.max(0, n - 5));
      if (avant.length) {
        const moy = function (arr) {
          return arr.reduce(function (t, x) { return t + x.moyenne; }, 0) / arr.length;
        };
        e.tendance = Math.round((moy(recent) - moy(avant)) * 100) / 100;
      }
    }
    return e;
  }).sort(function (a, b) { return b.nb - a.nb; });

  const total = scores.length;
  const trenteJours = new Date(now_().getTime() - 30 * 86400000);
  const recents = scores.filter(function (s) {
    const d = parseDate_(s.date);
    return d && d >= trenteJours;
  });

  // Meilleure séance de chaque discipline : elle porte l'étoile dans la liste.
  const meilleures = {};
  scores.forEach(function (s) {
    const d = s.discipline || '—';
    if (!meilleures[d] || s.moyenne > meilleures[d].moyenne) {
      meilleures[d] = { id: s.id, moyenne: s.moyenne };
    }
  });

  // Séances proposées dans le menu déroulant de la page Progression.
  const seances = scores.slice().reverse().slice(0, 80).map(function (s) {
    const g = (s.impacts || []).length ? groupement_(s.impacts, s.blason) : null;
    return {
      id: s.id, date: s.date, seance: s.seance, lieu: s.lieu,
      discipline: s.discipline, distance: s.distance, blason: s.blason,
      contexte: s.contexte, score: s.score, max: s.max,
      moyenne: s.moyenne,
      centrage: g ? g.centrage : null,
      perimetre: g ? g.perimetre : 0,
      avecImpacts: (s.impacts || []).length > 0,
      meilleure: !!(meilleures[s.discipline || '—'] &&
        meilleures[s.discipline || '—'].id === s.id),
    };
  });

  const points = scores.reduce(function (t, s) { return t + s.score; }, 0);
  const fleches = scores.reduce(function (t, s) { return t + s.nbFleches; }, 0);

  return {
    adherentId: String(adherentId),
    nbScores: total,
    nbScores30j: recents.length,
    volumeFleches: fleches,
    moyenneFleche: fleches ? Math.round((points / fleches) * 100) / 100 : 0,
    derniereSortie: total ? scores[total - 1].date : '',
    evolution: scores.filter(function (s) { return s.nbFleches; }).map(function (s) {
      return {
        date: s.date, moyenne: s.moyenne, score: s.score, max: s.max,
        seance: s.seance || s.discipline, lieu: s.lieu,
      };
    }),
    disciplines: disciplines,
    seances: ajouterCompetitions_(seances),
  };
}

/**
 * Classement du club sur une discipline (meilleur pourcentage par archer).
 * Il expose les résultats de tous les archers : encadrement uniquement.
 */
function apiClassement(jeton, discipline) {
  contexte_(jeton);           // classement visible par tous les membres
  const scores = readTable_(SHEETS.SCORES).map(serialiserScore_)
    .filter(function (s) { return !discipline || s.discipline === discipline; });

  const parArcher = {};
  scores.forEach(function (s) {
    const cle = s.adherentId;
    if (!parArcher[cle] || s.pourcentage > parArcher[cle].pourcentage) {
      parArcher[cle] = {
        adherentId: cle, archer: s.archer, score: s.score, max: s.max,
        pourcentage: s.pourcentage, date: s.date, discipline: s.discipline,
      };
    }
  });
  const liste = Object.keys(parArcher).map(function (k) { return parArcher[k]; });
  liste.sort(function (a, b) { return b.pourcentage - a.pourcentage; });
  return { ok: true, classement: liste.slice(0, 30) };
}

/**
 * Progression d'un archer : la sienne pour un membre, celle de n'importe quel
 * archer pour l'encadrement.
 */
function apiProgression(jeton, adherentId) {
  const ctx = contexte_(jeton);
  const cible = String(adherentId || ctx.id);
  if (cible !== ctx.id && !ctx.voitScores) {
    return { ok: false, message: 'Vous n’avez accès qu’à votre propre progression.' };
  }
  const a = trouverAdherentParId_(cible);
  if (!a) return { ok: false, message: 'Archer introuvable.' };
  return {
    ok: true,
    archer: a['Prénom'] + ' ' + a['Nom'],
    adherentId: cible,
    progression: calculerProgression_(cible),
  };
}

/**
 * Progression du club entier : toutes les parties, tous archers confondus.
 * Réservée à l'encadrement — c'est la vue « Tous les archers » de la page
 * Progression. Les séances issues d'une mini-compétition y figurent une fois
 * par participant, comme dans la progression individuelle.
 */
function apiProgressionClub(jeton) {
  const ctx = contexte_(jeton);
  if (!ctx.voitScores) {
    return { ok: false, message: 'Vue réservée à l’encadrement du club.' };
  }

  const scores = readTable_(SHEETS.SCORES).map(serialiserScore_)
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });

  const parDiscipline = {};
  scores.forEach(function (s) {
    const d = s.discipline || '—';
    if (!parDiscipline[d]) {
      parDiscipline[d] = {
        discipline: d, nb: 0, sommePoints: 0, sommeFleches: 0,
        meilleur: 0, meilleurMax: 0, meilleurDate: '', meilleurArcher: '', meilleureMoyenne: 0,
      };
    }
    const e = parDiscipline[d];
    e.nb++;
    e.sommePoints += s.score;
    e.sommeFleches += s.nbFleches;
    if (s.moyenne > e.meilleureMoyenne) {
      e.meilleureMoyenne = s.moyenne;
      e.meilleur = s.score;
      e.meilleurMax = s.max;
      e.meilleurDate = s.date;
      e.meilleurArcher = s.archer;
    }
  });

  const disciplines = Object.keys(parDiscipline).map(function (k) {
    const e = parDiscipline[k];
    e.moyenne = e.sommeFleches ? Math.round((e.sommePoints / e.sommeFleches) * 100) / 100 : 0;
    delete e.sommePoints;
    delete e.sommeFleches;
    return e;
  }).sort(function (a, b) { return b.nb - a.nb; });

  // Meilleure séance de chaque archer : elle porte l'étoile dans la liste.
  const meilleures = {};
  scores.forEach(function (s) {
    const cle = s.adherentId;
    if (!meilleures[cle] || s.moyenne > meilleures[cle].moyenne) {
      meilleures[cle] = { id: s.id, moyenne: s.moyenne };
    }
  });

  const seances = scores.slice().reverse().slice(0, 120).map(function (s) {
    const g = (s.impacts || []).length ? groupement_(s.impacts, s.blason) : null;
    return {
      id: s.id, date: s.date, seance: s.seance, lieu: s.lieu, archer: s.archer,
      adherentId: s.adherentId, discipline: s.discipline, distance: s.distance,
      blason: s.blason, contexte: s.contexte, score: s.score, max: s.max,
      moyenne: s.moyenne, centrage: g ? g.centrage : null,
      avecImpacts: (s.impacts || []).length > 0,
      meilleure: !!(meilleures[s.adherentId] && meilleures[s.adherentId].id === s.id),
    };
  });

  const points = scores.reduce(function (t, s) { return t + s.score; }, 0);
  const fleches = scores.reduce(function (t, s) { return t + s.nbFleches; }, 0);
  const archers = [];
  scores.forEach(function (s) {
    if (s.adherentId && archers.indexOf(s.adherentId) === -1) archers.push(s.adherentId);
  });

  return {
    ok: true,
    club: true,
    archer: 'Tous les archers',
    progression: {
      club: true,
      nbScores: scores.length,
      nbArchers: archers.length,
      volumeFleches: fleches,
      moyenneFleche: fleches ? Math.round((points / fleches) * 100) / 100 : 0,
      derniereSortie: scores.length ? scores[scores.length - 1].date : '',
      evolution: evolutionParDate_(scores),
      disciplines: disciplines,
      seances: ajouterCompetitions_(seances),
    },
  };
}

/** Moyenne du club jour par jour, toutes parties confondues. */
function evolutionParDate_(scores) {
  const parDate = {};
  const ordre = [];
  scores.forEach(function (s) {
    if (!s.nbFleches || !s.date) return;
    if (!parDate[s.date]) {
      parDate[s.date] = { date: s.date, points: 0, fleches: 0, parties: 0 };
      ordre.push(s.date);
    }
    const j = parDate[s.date];
    j.points += s.score;
    j.fleches += s.nbFleches;
    j.parties++;
  });
  return ordre.sort().map(function (d) {
    const j = parDate[d];
    return {
      date: d,
      moyenne: Math.round((j.points / j.fleches) * 100) / 100,
      score: j.points,
      max: j.fleches * POINTS_MAX_FLECHE,
      seance: j.parties + ' partie' + (j.parties > 1 ? 's' : ''),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Classement du club                                                   */
/* ------------------------------------------------------------------ */

/**
 * Coefficient de difficulté d'une partie. Ce qui compte pour l'archer, c'est
 * la taille sous laquelle il voit la cible : diamètre du blason rapporté à la
 * distance. Référence ×1 : blason de 40 cm à 18 m. Plus la cible paraît
 * petite, plus le coefficient grandit. L'exposant (paramètre « Pondération du
 * classement », 0,5 par défaut) adoucit l'écart : un 30 à 15 m compte 27,4,
 * un 30 à 18 m compte 30. Sans distance (parcours), aucune pondération.
 */
const REFERENCE_DIFFICULTE = 18 / 40;

function exposantPonderation_() {
  const v = Number(String(param_('Pondération du classement', 0.5)).replace(',', '.'));
  return isFinite(v) ? Math.max(0, Math.min(2, v)) : 0.5;
}

function coefDifficulte_(distance, blason, exposant) {
  const e = exposant === undefined ? exposantPonderation_() : exposant;
  const d = Number(distance);
  const rayon = rayonBlason_(blason);
  if (!e || !(d > 0) || !(rayon > 0)) return 1;
  return Math.round(Math.pow((d / (2 * rayon)) / REFERENCE_DIFFICULTE, e) * 1000) / 1000;
}

/**
 * Les groupements se mesurent en centimètres : à 30 m, un même geste disperse
 * les flèches deux fois plus qu'à 15 m. Ramenés à 18 m, ils se comparent.
 */
function coefGroupement_(distance, exposant) {
  const e = exposant === undefined ? exposantPonderation_() : exposant;
  const d = Number(distance);
  return e && d > 0 ? 18 / d : 1;
}

/**
 * Repères personnels de chaque archer, pour colorer ses parties : vert quand
 * une partie est meilleure que d'habitude, jaune dans la moyenne, rouge en
 * dessous. Chaque partie est ramenée à la difficulté de référence (distance et
 * blason) : un 9 de moyenne à 10 m n'est pas un 9 à 18 m.
 * { adherentId: { m: moyenne, s: écart-type, n: parties } }
 */
function referencesArchers_() {
  return memoCalcul_('referencesArchers', [SHEETS.SCORES, SHEETS.PARAMETRES], function () {
    const exposant = exposantPonderation_();
    const parArcher = {};
    readTable_(SHEETS.SCORES).map(serialiserScore_).forEach(function (s) {
      if (!s.adherentId || !s.nbFleches) return;
      (parArcher[s.adherentId] = parArcher[s.adherentId] || [])
        .push(s.moyenne * coefDifficulte_(s.distance, s.blason, exposant));
    });
    const out = {};
    Object.keys(parArcher).forEach(function (id) {
      const v = parArcher[id];
      const m = v.reduce(function (t, x) { return t + x; }, 0) / v.length;
      const e = Math.sqrt(v.reduce(function (t, x) { return t + (x - m) * (x - m); }, 0) / v.length);
      out[id] = { m: Math.round(m * 1000) / 1000, s: Math.round(e * 1000) / 1000, n: v.length };
    });
    return out;
  });
}

/**
 * Niveau général : un barème en points (1000 au total), où chaque résultat
 * rapporte des points selon une échelle fixe — aucune comparaison aux autres
 * archers, aucune perte avec le temps. Les composantes absentes (flèches non
 * pointées : pas de centrage ni de périmètre ; score global : pas de couronnes)
 * ne pénalisent pas : le total est ramené sur 1000 à partir de celles connues.
 * S'y ajoutent des bonus : places sur les podiums de mini-compétition, plumes
 * et flèches de progression obtenues.
 *
 * Les points de chaque composante :
 *  - moyenne par flèche : 30 pts par point (10 de moyenne = 300) ;
 *  - couronnes : 2 pts par % de jaune, 1 par % de rouge, 0,4 par % de bleu,
 *    0 pour le noir, −0,5 par % de blanc, −2 par % de flèches manquées ;
 *  - 10 : 1 pt par % de 10 (50 au plus) ;
 *  - meilleur score : 1 pt par % du maximum ; meilleure volée : 0,5 pt par % ;
 *  - centrage moyen : 60 pts à 0 cm, 0 à 10 cm ; meilleur centrage : 20 à 0 cm, 0 à 4 cm ;
 *  - périmètre moyen : 60 pts jusqu'à 8 cm, 0 à 80 cm ; meilleur : 20 jusqu'à 4 cm, 0 à 40 cm ;
 *  - régularité (écart d'une partie à l'autre, 3 parties au moins) : 60 pts à 0, 0 à 1,5 ;
 *  - expérience : jusqu'à 60 pts pour les flèches tirées (5000) et 20 pour les parties (50).
 * Les centimètres sont ramenés à 18 m, les points à la difficulté de référence
 * (classement pondéré).
 */
const BAREME_GENERAL = {
  total: 1000,
  couronnes: { jaune: 2, rouge: 1, bleu: 0.4, noir: 0, blanc: -0.5, manquee: -2 },
  bonus: { premier: 15, deuxieme: 8, troisieme: 4, niveau: 5 },
};

/** Couronne d'une valeur de flèche. */
function couronneDe_(v) {
  return v >= 9 ? 'jaune' : v >= 7 ? 'rouge' : v >= 5 ? 'bleu' : v >= 3 ? 'noir' : v >= 1 ? 'blanc' : 'manquee';
}

/** Points de couronnes d'une répartition {0..10: nombre}, avant plafonnement. */
function pointsCouronnes_(zones) {
  const t = BAREME_GENERAL.couronnes;
  let total = 0;
  let pts = 0;
  ZONES.forEach(function (v) {
    const n = Number(zones[v]) || 0;
    total += n;
    pts += n * t[couronneDe_(v)];
  });
  return total ? (pts / total) * 100 : null;
}

const borne_ = function (x) { return Math.max(0, Math.min(1, x)); };
const echelleLog_ = function (n, plein) { return borne_(Math.log(1 + n) / Math.log(1 + plein)); };

/**
 * Points du niveau général d'un archer. `d` : moyenne, couronnes (pts/100
 * flèches, ou null), repartition (% par couronne), tauxDix, meilleurPct,
 * meilleureVoleePct, centrageMoyen, meilleurCentrage, perimetreMoyen,
 * meilleurPerimetre, regularite (null sous 3 parties), fleches, parties,
 * podiums { premier, deuxieme, troisieme }, niveaux.
 */
function scoreGeneral_(d) {
  const nul = function (v) { return v === null || v === undefined || !isFinite(v); };
  const r = function (v, n) { const p = Math.pow(10, n || 0); return Math.round(v * p) / p; };
  const c = [
    { code: 'moyenne', libelle: 'Moyenne par flèche', max: 300, v: d.moyenne,
      pts: function (v) { return v * 30; }, texte: function (v) { return r(v, 2) + ' pts/fl.'; } },
    { code: 'couronnes', libelle: 'Couronnes (jaune, rouge, bleu… manquées)', max: 200, v: d.couronnes,
      pts: function (v) { return Math.max(0, Math.min(200, v)); },
      texte: function () {
        const p = d.repartition || {};
        return ['jaune', 'rouge', 'bleu', 'noir', 'blanc', 'manquee'].map(function (k) {
          return (k === 'manquee' ? 'manquées' : k) + ' ' + r(p[k] || 0, 0) + ' %';
        }).join(' · ');
      } },
    { code: 'dix', libelle: 'Taux de 10', max: 50, v: d.tauxDix,
      pts: function (v) { return Math.min(50, v); }, texte: function (v) { return r(v, 1) + ' %'; } },
    { code: 'meilleurScore', libelle: 'Meilleur score', max: 100, v: d.meilleurPct,
      pts: function (v) { return v; }, texte: function (v) { return r(v, 1) + ' %'; } },
    { code: 'meilleureVolee', libelle: 'Meilleure volée', max: 50, v: d.meilleureVoleePct,
      pts: function (v) { return v / 2; }, texte: function (v) { return r(v, 1) + ' %'; } },
    { code: 'centrageMoyen', libelle: 'Centrage moyen', max: 60, v: d.centrageMoyen,
      pts: function (v) { return 60 * borne_(1 - v / 10); }, texte: function (v) { return r(v, 1) + ' cm'; } },
    { code: 'meilleurCentrage', libelle: 'Meilleur centrage', max: 20, v: d.meilleurCentrage,
      pts: function (v) { return 20 * borne_(1 - v / 4); }, texte: function (v) { return r(v, 1) + ' cm'; } },
    { code: 'perimetreMoyen', libelle: 'Périmètre moyen', max: 60, v: d.perimetreMoyen,
      pts: function (v) { return 60 * borne_(1 - (v - 8) / 72); }, texte: function (v) { return r(v, 1) + ' cm'; } },
    { code: 'meilleurPerimetre', libelle: 'Meilleur périmètre', max: 20, v: d.meilleurPerimetre,
      pts: function (v) { return 20 * borne_(1 - (v - 4) / 36); }, texte: function (v) { return r(v, 1) + ' cm'; } },
    { code: 'regularite', libelle: 'Régularité', max: 60, v: d.regularite,
      pts: function (v) { return 60 * borne_(1 - v / 1.5); }, texte: function (v) { return '± ' + r(v, 2); } },
    { code: 'fleches', libelle: 'Flèches tirées', max: 60, v: d.fleches,
      pts: function (v) { return 60 * echelleLog_(v, 5000); }, texte: function (v) { return String(v); } },
    { code: 'parties', libelle: 'Parties', max: 20, v: d.parties,
      pts: function (v) { return 20 * echelleLog_(v, 50); }, texte: function (v) { return String(v); } },
  ];
  let obtenus = 0;
  let possibles = 0;
  const composantes = c.map(function (x) {
    if (nul(x.v)) return { code: x.code, libelle: x.libelle, max: x.max, absent: true };
    const pts = x.pts(x.v);
    obtenus += pts;
    possibles += x.max;
    return { code: x.code, libelle: x.libelle, max: x.max, points: r(pts, 1), valeur: x.texte(x.v) };
  });
  const base = possibles ? (obtenus * BAREME_GENERAL.total) / possibles : 0;
  const b = BAREME_GENERAL.bonus;
  const pod = d.podiums || {};
  const bonus = [];
  if (pod.premier) bonus.push({ libelle: pod.premier + ' mini-compétition' + (pod.premier > 1 ? 's' : '') + ' gagnée' + (pod.premier > 1 ? 's' : ''), points: pod.premier * b.premier });
  if (pod.deuxieme) bonus.push({ libelle: pod.deuxieme + ' fois 2ᵉ', points: pod.deuxieme * b.deuxieme });
  if (pod.troisieme) bonus.push({ libelle: pod.troisieme + ' fois 3ᵉ', points: pod.troisieme * b.troisieme });
  if (d.niveaux) bonus.push({ libelle: d.niveaux + ' plume' + (d.niveaux > 1 ? 's' : '') + ' ou flèche' + (d.niveaux > 1 ? 's' : '') + ' obtenue' + (d.niveaux > 1 ? 's' : ''), points: d.niveaux * b.niveau });
  const totalBonus = bonus.reduce(function (t, x) { return t + x.points; }, 0);
  return {
    total: Math.round(base + totalBonus),
    base: Math.round(base),
    ramene: possibles < BAREME_GENERAL.total,
    composantes: composantes,
    bonus: bonus,
  };
}

/**
 * Mini-compétition de chaque partie : { scoreId: { id, rang, nb, exAequo,
 * adherentId, date } }. Une partie l'est par son identifiant (colonne
 * « Compétition », remplie depuis cette version) ; les plus anciennes sont
 * retrouvées dans l'onglet Compétitions : même archer, même jour, même score,
 * même nombre de flèches. Deux mini-compétitions du même soir, au même nom,
 * restent ainsi bien distinctes. Rang partagé en cas d'égalité.
 */
function competitionsDesScores_() {
  return memoCalcul_('competitionsDesScores', [SHEETS.SCORES], function () {
    const parCompetition = {};
    const sansId = [];
    readTable_(SHEETS.SCORES).forEach(function (r) {
      const e = {
        scoreId: String(r['ID']), adherentId: String(r['AdhérentID']), score: toNumber_(r['Score']),
        // Date de cellule, ou texte « 28/11/2026 » tapé à la main.
        nb: toNumber_(r['Nb flèches']), date: isoDate_(r['Date']) || isoDate_(parseDate_(r['Date'])),
      };
      const id = String(r['Compétition'] || '');
      if (id) (parCompetition[id] = parCompetition[id] || []).push(e);
      else sansId.push(e);
    });
    if (ongletPresent_(SHEETS.COMPETITIONS)) {
      readTable_(SHEETS.COMPETITIONS).forEach(function (r) {
        if (String(r['Statut']) !== 'Enregistrée' || parCompetition[String(r['ID'])]) return;
        const c = serialiserCompetition_(r);
        if (c.reglages.passage) return;
        const date = isoDate_(c.reglages.date || c.date) || isoDate_(parseDate_(c.reglages.date || c.date));
        const membres = [];
        c.participants.forEach(function (p) {
          const fl = ((c.cartes[p.id] || {}).fleches || []).filter(function (v) { return v !== null && v !== undefined; });
          if (!fl.length) return;
          const total = fl.reduce(function (t, v) { return t + Number(v); }, 0);
          for (let k = 0; k < sansId.length; k++) {
            const e = sansId[k];
            if (!e.pris && e.adherentId === String(p.id) && e.date === date && e.score === total && e.nb === fl.length) {
              e.pris = true;
              membres.push(e);
              break;
            }
          }
        });
        if (membres.length) parCompetition[c.id] = membres;
      });
    }
    const out = {};
    Object.keys(parCompetition).forEach(function (cid) {
      const liste = parCompetition[cid];
      if (liste.length < 2) return;
      liste.sort(function (a, b) { return b.score - a.score; });
      let rang = 0;
      let precedent = null;
      liste.forEach(function (e, i) {
        if (e.score !== precedent) { rang = i + 1; precedent = e.score; }
        out[e.scoreId] = {
          id: cid, rang: rang, nb: liste.length, adherentId: e.adherentId, date: e.date, score: e.score,
          exAequo: liste.filter(function (x) { return x.score === e.score; }).length > 1,
        };
      });
    });
    return out;
  });
}

/** Ajoute à des parties sérialisées leur mini-compétition et leur place. */
function ajouterCompetitions_(parties) {
  const m = competitionsDesScores_();
  (parties || []).forEach(function (s) {
    const c = m[s.id];
    if (!c) return;
    s.competition = c.id;
    s.rang = c.rang;
    s.exAequo = c.exAequo;
    s.nbCompetiteurs = c.nb;
  });
  return parties;
}

/**
 * Bilan de mini-compétitions de chaque archer : participations, victoires
 * (dont partagées), 2ᵉ et 3ᵉ places, face-à-face avec chaque adversaire, et la
 * liste des mini-compétitions. { adherentId: { … } }
 */
function bilansCompetitions_(depuis) {
  const m = competitionsDesScores_();
  const parCompetition = {};
  Object.keys(m).forEach(function (scoreId) {
    const e = m[scoreId];
    if (depuis && e.date < depuis) return;
    (parCompetition[e.id] = parCompetition[e.id] || []).push(Object.assign({ scoreId: scoreId }, e));
  });
  const out = {};
  Object.keys(parCompetition).forEach(function (cid) {
    const membres = parCompetition[cid];
    membres.forEach(function (e) {
      const b = out[e.adherentId] = out[e.adherentId] || {
        participations: 0, victoires: 0, partagees: 0, deuxiemes: 0, troisiemes: 0, adversaires: {}, liste: [],
        points: 0,
      };
      b.participations++;
      b.points += e.score;
      if (e.rang === 1) { b.victoires++; if (e.exAequo) b.partagees++; }
      if (e.rang === 2) b.deuxiemes++;
      if (e.rang === 3) b.troisiemes++;
      membres.forEach(function (x) {
        if (x.adherentId === e.adherentId) return;
        const f = b.adversaires[x.adherentId] = b.adversaires[x.adherentId] ||
          { gagnees: 0, nulles: 0, perdues: 0, ecart: 0, plusLarge: null, plusLourde: null };
        if (e.score > x.score) f.gagnees++;
        else if (e.score < x.score) f.perdues++;
        else f.nulles++;
        // Écarts de points : cumul, plus large victoire, plus lourde défaite.
        const d = e.score - x.score;
        f.ecart += d;
        if (d > 0 && (f.plusLarge === null || d > f.plusLarge)) f.plusLarge = d;
        if (d < 0 && (f.plusLourde === null || d < f.plusLourde)) f.plusLourde = d;
      });
      b.liste.push({ id: cid, scoreId: e.scoreId, date: e.date, rang: e.rang, nb: e.nb, score: e.score, exAequo: e.exAequo });
    });
  });
  Object.keys(out).forEach(function (k) {
    const b = out[k];
    b.liste.sort(function (a, c) { return a.date < c.date ? 1 : a.date > c.date ? -1 : 0; });
    b.moyennePoints = Math.round((b.points / b.participations) * 10) / 10;
    Object.keys(b.adversaires).forEach(function (id) {
      const f = b.adversaires[id];
      f.duels = f.gagnees + f.nulles + f.perdues;
      f.ecartMoyen = Math.round((f.ecart / f.duels) * 10) / 10;
    });
  });
  return out;
}

/**
 * Les mini-compétitions où deux archers se sont affrontés, de la plus ancienne
 * à la plus récente : [{ id, date, nb, a: { score, rang, scoreId }, b: {…} }].
 */
function duelsCompetitions_(idA, idB) {
  const m = competitionsDesScores_();
  const parCompetition = {};
  Object.keys(m).forEach(function (scoreId) {
    const e = m[scoreId];
    if (e.adherentId !== String(idA) && e.adherentId !== String(idB)) return;
    const c = parCompetition[e.id] = parCompetition[e.id] || { id: e.id, date: e.date, nb: e.nb };
    c[e.adherentId === String(idA) ? 'a' : 'b'] = { score: e.score, rang: e.rang, scoreId: scoreId };
  });
  return Object.keys(parCompetition).map(function (k) { return parCompetition[k]; })
    .filter(function (c) { return c.a && c.b; })
    .sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; });
}

/** Podiums de mini-compétition : { adherentId: { premier, deuxieme, troisieme } }. */
function podiumsCompetitions_(depuis) {
  const m = competitionsDesScores_();
  const out = {};
  Object.keys(m).forEach(function (scoreId) {
    const e = m[scoreId];
    if (e.rang > 3 || (depuis && e.date < depuis)) return;
    const o = out[e.adherentId] = out[e.adherentId] || { premier: 0, deuxieme: 0, troisieme: 0 };
    o[['premier', 'deuxieme', 'troisieme'][e.rang - 1]]++;
  });
  return out;
}

/**
 * Tous les indicateurs de chaque archer actif, sur les parties retenues par
 * les filtres. Le navigateur trie ensuite selon le critère choisi, sans
 * nouvel appel au serveur. Centrage et périmètre sont en centimètres : écart
 * entre le centre du groupe et le centre de la cible, longueur de la
 * « ficelle » autour des flèches d'une volée.
 * `filtres` : { discipline, distance, periode (jours), arme, categorie, minParties }
 */
function apiClassementClub(jeton, filtres) {
  const ctx = contexte_(jeton);
  const f = filtres || {};
  // Le classement parcourt toutes les parties de tous les archers : on le
  // garde tant que ni les scores ni la liste des inscrits n'ont bougé.
  const r = memoCalcul_('classement|' + JSON.stringify(f), [SHEETS.SCORES, SHEETS.ADHERENTS, SHEETS.PARAMETRES, SHEETS.PASSAGES], function () {
    return calculerClassementClub_(f);
  });
  // Le classement est le même pour tout le monde : seule la ligne « moi »
  // dépend de celui qui regarde, elle est donc posée après coup.
  if (r && r.archers) {
    r.archers.forEach(function (a) { a.moi = a.id === ctx.id; });
  }
  return r;
}

function calculerClassementClub_(filtres) {
  const f = filtres || {};
  const depuis = Number(f.periode)
    ? isoDate_(new Date(now_().getTime() - Number(f.periode) * 86400000)) : '';
  const arrondi = function (v, n) { const p = Math.pow(10, n || 0); return Math.round(v * p) / p; };
  // Classement pondéré par défaut ; « brut » compare les points tels quels.
  const exposant = f.brut ? 0 : exposantPonderation_();
  const moyenneDe = function (t) { return t.reduce(function (x, y) { return x + y; }, 0) / t.length; };

  const archers = {};
  readTable_(SHEETS.ADHERENTS).forEach(function (r) {
    if (String(r['Statut'] || 'Actif') === 'Inactif') return;
    if (f.arme && String(r['Arme']) !== f.arme) return;
    if (f.categorie && String(r['Catégorie']) !== f.categorie) return;
    archers[String(r['ID'])] = {
      id: String(r['ID']), nom: r['Prénom'] + ' ' + r['Nom'],
      categorie: String(r['Catégorie'] || ''), arme: String(r['Arme'] || ''),
      fleches: 0, points: 0, dix: 0, pointsBruts: 0, moyennes: [], ecarts: [], perimetres: [], liste: [],
      couronnesPts: 0, couronnesFleches: 0, dixZones: 0,
      repartition: { jaune: 0, rouge: 0, bleu: 0, noir: 0, blanc: 0, manquee: 0 },
      meilleurScore: null, meilleureVolee: null, meilleurCentrage: null, meilleurPerimetre: null,
    };
  });

  readTable_(SHEETS.SCORES).map(serialiserScore_).forEach(function (s) {
    const a = archers[s.adherentId];
    if (!a || !s.nbFleches) return;
    if (f.discipline && s.discipline !== f.discipline) return;
    if (f.distance && s.distance !== Number(f.distance)) return;
    if (depuis && s.date < depuis) return;

    const k = coefDifficulte_(s.distance, s.blason, exposant);
    const kg = coefGroupement_(s.distance, exposant);
    const partie = {
      id: s.id, date: s.date, seance: s.seance || s.discipline, blason: s.blason,
      distance: s.distance, coef: k,
    };
    a.fleches += s.nbFleches;
    a.points += s.score * k;
    a.pointsBruts += s.score;
    a.dix += s.dix * k;
    a.moyennes.push(s.moyenne * k);
    if (s.avecZones) {
      const zonesTotal = ZONES.reduce(function (t, v) { return t + (Number(s.zones[v]) || 0); }, 0);
      if (zonesTotal) {
        a.couronnesPts += pointsCouronnes_(s.zones) * k * zonesTotal;
        a.couronnesFleches += zonesTotal;
        a.dixZones += (Number(s.zones[10]) || 0) * k;
        ZONES.forEach(function (v) { a.repartition[couronneDe_(v)] += Number(s.zones[v]) || 0; });
      }
    }
    const pct = arrondi(s.pourcentage * k, 1);
    if (!a.meilleurScore || pct > a.meilleurScore.pct) {
      a.meilleurScore = Object.assign({ score: s.score, max: s.max, pct: pct, pctBrut: s.pourcentage }, partie);
    }

    const perimetresPartie = [];
    detailVolees_(s).forEach(function (v) {
      if (v.nbFleches) {
        const pct = arrondi((v.total / v.max) * 100 * k, 1);
        if (!a.meilleureVolee || pct > a.meilleureVolee.pct ||
            (pct === a.meilleureVolee.pct && v.total > a.meilleureVolee.total)) {
          a.meilleureVolee = Object.assign({ total: v.total, max: v.max, pct: pct, volee: v.numero }, partie);
        }
      }
      if (v.impacts.length >= 3 && v.perimetre) {
        const cm = arrondi(v.perimetre * kg, 1);
        perimetresPartie.push(cm);
        a.perimetres.push(cm);
        if (!a.meilleurPerimetre || cm < a.meilleurPerimetre.cm) {
          a.meilleurPerimetre = Object.assign({ cm: cm, cmBrut: v.perimetre, volee: v.numero }, partie);
        }
      }
    });

    let ecart = null;
    if ((s.impacts || []).length) {
      const g = groupement_(s.impacts, s.blason);
      if (g) {
        ecart = arrondi(g.ecartCentre * kg, 1);
        a.ecarts.push(ecart);
        if (!a.meilleurCentrage || ecart < a.meilleurCentrage.cm) {
          a.meilleurCentrage = Object.assign({ cm: ecart, cmBrut: g.ecartCentre }, partie);
        }
      }
    }

    a.liste.push(Object.assign({
      score: s.score, max: s.max, moyenne: arrondi(s.moyenne * k, 2), moyenneBrute: s.moyenne,
      fleches: s.nbFleches, dix: s.dix,
      ecart: ecart,
      perimetre: perimetresPartie.length ? arrondi(moyenneDe(perimetresPartie), 1) : null,
    }, partie));
  });

  const minParties = Math.max(1, Number(f.minParties) || 1);
  const lignes = Object.keys(archers).map(function (k) { return archers[k]; })
    .filter(function (a) { return a.liste.length >= minParties; })
    .map(function (a) {
      let regularite = null;
      if (a.moyennes.length >= 3) {
        const m = moyenneDe(a.moyennes);
        regularite = arrondi(Math.sqrt(moyenneDe(a.moyennes.map(function (x) { return (x - m) * (x - m); }))), 2);
      }
      a.liste.sort(function (x, y) { return x.date < y.date ? 1 : x.date > y.date ? -1 : 0; });
      return {
        id: a.id, nom: a.nom, categorie: a.categorie, arme: a.arme,
        parties: a.liste.length, fleches: a.fleches, points: a.pointsBruts,
        moyenne: arrondi(a.points / a.fleches, 2),
        moyenneBrute: arrondi(a.pointsBruts / a.fleches, 2),
        tauxDix: arrondi((a.dix / a.fleches) * 100, 1),
        meilleurScore: a.meilleurScore,
        meilleureVolee: a.meilleureVolee,
        meilleurCentrage: a.meilleurCentrage,
        centrageMoyen: a.ecarts.length ? arrondi(moyenneDe(a.ecarts), 1) : null,
        meilleurPerimetre: a.meilleurPerimetre,
        perimetreMoyen: a.perimetres.length ? arrondi(moyenneDe(a.perimetres), 1) : null,
        regularite: regularite,
        liste: a.liste,
      };
    });

  // Niveau général : le barème (voir BAREME_GENERAL), plus les bonus.
  const podiums = podiumsCompetitions_(depuis);
  const bilans = bilansCompetitions_(depuis);
  const niveaux = typeof niveauxClub_ === 'function' ? niveauxClub_() : {};
  lignes.forEach(function (l) {
    const a = archers[l.id];
    const total = a.couronnesFleches;
    const repartition = {};
    Object.keys(a.repartition).forEach(function (k) {
      repartition[k] = total ? (a.repartition[k] / total) * 100 : 0;
    });
    const g = scoreGeneral_({
      moyenne: l.moyenne,
      couronnes: total ? a.couronnesPts / total : null,
      repartition: repartition,
      // Taux de 10 sur les seules flèches détaillées (un score global n'en dit rien).
      tauxDix: total ? (a.dixZones / total) * 100 : null,
      meilleurPct: l.meilleurScore ? l.meilleurScore.pct : null,
      meilleureVoleePct: l.meilleureVolee ? l.meilleureVolee.pct : null,
      centrageMoyen: l.centrageMoyen,
      meilleurCentrage: l.meilleurCentrage ? l.meilleurCentrage.cm : null,
      perimetreMoyen: l.perimetreMoyen,
      meilleurPerimetre: l.meilleurPerimetre ? l.meilleurPerimetre.cm : null,
      regularite: l.regularite,
      fleches: l.fleches,
      parties: l.parties,
      podiums: podiums[l.id],
      niveaux: (niveaux[l.id] || []).length,
    });
    l.indice = g.total;
    l.general = g;
    l.competitions = bilans[l.id] || null;
  });

  return {
    ok: true, archers: lignes, bareme: BAREME_GENERAL, depuis: depuis,
    pondere: !!exposant, exposant: exposant,
  };
}
