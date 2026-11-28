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
    seances: seances,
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
      seances: seances,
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
 * Niveau général : un score, pas une note. On l'exprime comme un vrai résultat
 * de tir — les points qu'obtiendrait l'archer sur 60 flèches à 18 m, blason de
 * 40 cm (la référence ×1 de la pondération), soit 600 au maximum. Il réunit :
 *  - la moyenne par flèche des parties, chacune pesée par son nombre de flèches
 *    et par sa fraîcheur (une partie de trois mois compte moitié moins) : 70 % ;
 *  - la moyenne des trois meilleures parties, ce dont l'archer est capable : 30 % ;
 *  - la régularité : chaque point d'écart-type d'une partie à l'autre retire
 *    un quart de point par flèche ;
 *  - la fiabilité : avec peu de flèches, le niveau est rapproché de celui du
 *    club (une seule bonne partie ne fait pas un champion) ; au-delà de
 *    quelques parties, ce rapprochement devient négligeable.
 */
const NIVEAU_GENERAL = {
  flechesReference: 60,     // résultat exprimé sur 60 flèches
  demiVieJours: 90,         // une partie de 90 jours pèse moitié moins
  partMoyenne: 0.7,
  partMeilleures: 0.3,
  nbMeilleures: 3,
  penaliteEcart: 0.25,      // points par flèche retirés par point d'écart-type
  flechesFiabilite: 90,     // à 90 flèches, fiabilité de 50 %
};

/** Niveau d'un archer avant le rapprochement vers le club. `parties` : { date, moyenne, fleches }. */
function niveauArcher_(parties, aujourdhui) {
  const N = NIVEAU_GENERAL;
  const ref = aujourdhui || isoDate_(now_());
  const jours = function (iso) {
    return Math.max(0, (new Date(ref + 'T12:00:00') - new Date(String(iso) + 'T12:00:00')) / 86400000);
  };
  let somme = 0, poidsTotal = 0, flechesEffectives = 0;
  parties.forEach(function (p) {
    const fraicheur = Math.pow(0.5, jours(p.date) / N.demiVieJours);
    const poids = p.fleches * fraicheur;
    somme += p.moyenne * poids;
    poidsTotal += poids;
    // La fiabilité compte toutes les flèches tirées : une partie ancienne
    // reste une preuve de niveau, c'est seulement son poids qui baisse.
    flechesEffectives += p.fleches;
  });
  if (!poidsTotal) return null;
  const moyenneRecente = somme / poidsTotal;
  const meilleures = parties.map(function (p) { return p.moyenne; }).sort(function (a, b) { return b - a; })
    .slice(0, N.nbMeilleures);
  const potentiel = meilleures.reduce(function (t, v) { return t + v; }, 0) / meilleures.length;
  let ecart = 0;
  if (parties.length >= 3) {
    const m = parties.reduce(function (t, p) { return t + p.moyenne; }, 0) / parties.length;
    ecart = Math.sqrt(parties.reduce(function (t, p) { return t + (p.moyenne - m) * (p.moyenne - m); }, 0) / parties.length);
  }
  const valeur = Math.max(0, N.partMoyenne * moyenneRecente + N.partMeilleures * potentiel - N.penaliteEcart * ecart);
  return {
    valeur: valeur, moyenneRecente: moyenneRecente, potentiel: potentiel, ecart: ecart,
    flechesEffectives: flechesEffectives,
  };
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
  const r = memoCalcul_('classement|' + JSON.stringify(f), [SHEETS.SCORES, SHEETS.ADHERENTS, SHEETS.PARAMETRES], function () {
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

  // Niveau général (voir NIVEAU_GENERAL) : chaque archer, puis le
  // rapprochement vers la moyenne du club selon le nombre de flèches.
  const N = NIVEAU_GENERAL;
  const aujourdhui = isoDate_(now_());
  const bruts = lignes.map(function (l) {
    return niveauArcher_(l.liste.map(function (p) {
      return { date: p.date, moyenne: p.moyenne, fleches: p.fleches };
    }), aujourdhui);
  });
  const valeurs = bruts.filter(Boolean).map(function (b) { return b.valeur; });
  const club = valeurs.length ? valeurs.reduce(function (t, v) { return t + v; }, 0) / valeurs.length : 0;
  lignes.forEach(function (l, k) {
    const b = bruts[k];
    if (!b) { l.indice = null; return; }
    const fiabilite = b.flechesEffectives / (b.flechesEffectives + N.flechesFiabilite);
    const niveau = fiabilite * b.valeur + (1 - fiabilite) * club;
    l.indice = Math.round(niveau * N.flechesReference);
    l.niveau = {
      parFleche: arrondi(niveau, 2),
      moyenneRecente: arrondi(b.moyenneRecente, 2),
      potentiel: arrondi(b.potentiel, 2),
      ecart: arrondi(b.ecart, 2),
      fiabilite: Math.round(fiabilite * 100),
    };
  });

  return {
    ok: true, archers: lignes, niveauGeneral: NIVEAU_GENERAL, depuis: depuis,
    pondere: !!exposant, exposant: exposant,
  };
}
