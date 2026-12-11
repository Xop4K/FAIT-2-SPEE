import { describe, expect, it } from 'vitest';
import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getSalleEffectiveMateriels,
  SALLE_ALL_EQUIPMENT_NAMES,
} from '../src/data/catalog';
import {
  classifyMovementPattern,
  generateThreeProgrammes,
  getExerciseMovementFamily,
  type GeneratedProgrammeOption,
} from '../src/services/programGenerator';
import {
  assessExerciseSafety,
  NON_MEDICAL_SAFETY_DISCLAIMER,
} from '../src/services/safetyFilter';
import { createDefaultUserProfile } from '../src/services/storage';
import {
  DEFAULT_TRANSITION_SETTINGS,
  estimateWorkoutBreakdown,
  getEffectiveTransitionSettings,
  getSetupSecondsForCategory,
  getTransitionCategory,
} from '../src/services/workoutAdapter';
import type {
  PhysicalLimitation,
  Salle,
  UserPreferences,
  UserProfile,
} from '../src/types/workout';

const DEFAULT_PREFS: UserPreferences = {
  dureeReposDefaut: 90,
  sonFinRepos: true,
  objectifHebdo: 3,
};

const FULL_GYM: Salle = {
  id: 1,
  nom: 'Salle complète',
  materiels: [
    'Poids du corps (sol)',
    'Haltères',
    'Barre droite',
    'Barre EZ',
    'Rack à squat / Cage',
    'Banc plat',
    'Banc inclinable / déclinable',
    'Barre de traction',
    'Barres parallèles / Dips',
    'Poulie haute',
    'Poulie basse',
    'Poulie réglable (colonne)',
    'Vis-à-vis (double poulie)',
    'Corde (poulie)',
    'Poignée en V / Triangle',
    'Presse à cuisses / Hack squat',
    'Machine Leg Extension',
    'Machine Leg Curl',
    'Machine Abducteurs / Adducteurs',
    'Machine à mollets',
    'Machine Pectoraux (Chest / Pec Deck)',
    'Machine Dos (Tirage / Rowing)',
    'Machine Épaules (Press / Élévations)',
    'Machine Bras (Biceps / Triceps)',
    'Machines Cardio (Tapis / Vélo / Elliptique)',
  ],
};

const HOME_DUMBBELL_GYM: Salle = {
  id: 2,
  nom: 'Home Gym Haltères',
  materiels: ['Poids du corps (sol)', 'Haltères', 'Banc plat'],
  tempsTransition: {
    pouliesSec: 300,
    barresSec: 240,
    halteresSec: 60,
    machinesSec: 180,
    corpsSec: 30,
    memeMaterielPourcent: 40,
  },
};

const BODYWEIGHT_ONLY_GYM: Salle = {
  id: 3,
  nom: 'Poids du corps uniquement',
  materiels: ['Poids du corps (sol)'],
};

function getAllExercises(opt: GeneratedProgrammeOption) {
  return opt.days.flatMap((d) => d.exercices);
}

describe('Étape 3 — Refonte du moteur de génération des programmes', () => {
  it('conserve les 1 324 exercices et tous les identifiants du catalogue intacts', () => {
    expect(EXERCICES_CATALOG.length).toBe(1324);
    expect(EXERCICES_BY_ID.size).toBe(1324);
  });

  it('respecte l’objectif principal et l’ordre des objectifs multiples sans basculer arbitrairement vers prise_masse', () => {
    const profileForce: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'force',
      objectifs: ['force', 'perte_graisse'],
      seancesParSemaine: 4,
      sallePrefereeId: FULL_GYM.id,
      dureeMaxSeanceMin: 75,
    };

    const optsForce = generateThreeProgrammes(profileForce, [FULL_GYM], DEFAULT_PREFS);
    const eqForce = optsForce.find((o) => o.strategie === 'equilibre')!;
    const objForce = optsForce.find((o) => o.strategie === 'objectif')!;

    expect(eqForce.objectifsUtilises).toEqual(['force', 'perte_graisse']);
    expect(eqForce.sousTitre).toContain('Force maximale');
    expect(eqForce.sousTitre).not.toContain('Prise de masse');
    expect(eqForce.reposSec).toBeGreaterThanOrEqual(115);

    const compoundSetsInForce = getAllExercises(objForce).filter((ex) => ex.repetitionsMax <= 8);
    expect(compoundSetsInForce.length).toBeGreaterThan(0);

    const profileEndurance: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'endurance',
      objectifs: ['endurance', 'remise_en_forme'],
      seancesParSemaine: 3,
      sallePrefereeId: FULL_GYM.id,
      dureeMaxSeanceMin: 60,
    };

    const optsEnd = generateThreeProgrammes(profileEndurance, [FULL_GYM], DEFAULT_PREFS);
    const eqEnd = optsEnd.find((o) => o.strategie === 'equilibre')!;
    expect(eqEnd.objectifsUtilises).toEqual(['endurance', 'remise_en_forme']);
    expect(eqEnd.sousTitre).toContain('Endurance musculaire');
    expect(eqEnd.reposSec).toBeLessThanOrEqual(65);
    expect(getAllExercises(eqEnd)[0].repetitionsMin).toBeGreaterThanOrEqual(13);
  });

  it('maintient l’équilibre poussée/tirage, évite les doublons de famille dans une séance et optimise l’espacement des jours', () => {
    for (const freq of [2, 3, 4, 5, 6] as const) {
      const profile: UserProfile = {
        ...createDefaultUserProfile(),
        niveau: freq <= 2 ? 'debutant' : freq >= 5 ? 'avance' : 'intermediaire',
        objectifPrincipal: 'prise_masse',
        objectifs: ['prise_masse'],
        seancesParSemaine: freq,
        joursDisponibles: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
        sallePrefereeId: FULL_GYM.id,
        dureeMaxSeanceMin: 75,
      };

      const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
      const eq = options.find((o) => o.strategie === 'equilibre')!;

      expect(eq.days).toHaveLength(freq);
      expect(eq.equilibrePousseeTirage).toBeDefined();
      expect(eq.equilibrePousseeTirage!.equilibre).toBe(true);
      expect(eq.equilibrePousseeTirage!.tirageSeries).toBeGreaterThan(0);
      expect(eq.equilibrePousseeTirage!.pousseeSeries).toBeGreaterThan(0);

      // Pas de doublon d'exercice ni de famille biomécanique identique le même jour
      for (const day of eq.days) {
        const ids = day.exercices.map((e) => e.exerciceId);
        expect(new Set(ids).size).toBe(ids.length);

        const families = day.exercices.map((e) => {
          const item = EXERCICES_BY_ID.get(e.exerciceId)!;
          return getExerciseMovementFamily(item, classifyMovementPattern(item));
        });
        expect(new Set(families).size).toBe(families.length);
      }

      // Pour 2 séances sur semaine ouverte, ne doit jamais coller Dimanche et Lundi à 24h
      if (freq === 2) {
        expect(eq.days.map((d) => d.jour)).not.toEqual(['Lun', 'Dim']);
      }
    }
  });

  it('différencie réellement les trois stratégies (exercices, structure, matériel et priorités)', () => {
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'force',
      objectifs: ['force', 'prise_masse'],
      prioritesMusculaires: ['Dos', 'Pectoraux'],
      seancesParSemaine: 4,
      sallePrefereeId: FULL_GYM.id,
      dureeMaxSeanceMin: 60,
    };

    const [eq, opt, obj] = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);

    expect(eq.strategie).toBe('equilibre');
    expect(opt.strategie).toBe('optimise');
    expect(obj.strategie).toBe('objectif');

    const idsEq = new Set(getAllExercises(eq).map((e) => e.exerciceId));
    const idsOpt = new Set(getAllExercises(opt).map((e) => e.exerciceId));
    const idsObj = new Set(getAllExercises(obj).map((e) => e.exerciceId));

    // Les ensembles d'exercices choisis doivent réellement diverger entre les stratégies
    const diffEqOpt = [...idsOpt].filter((id) => !idsEq.has(id)).length;
    const diffEqObj = [...idsObj].filter((id) => !idsEq.has(id)).length;
    const diffOptObj = [...idsObj].filter((id) => !idsOpt.has(id)).length;

    expect(diffEqOpt).toBeGreaterThan(0);
    expect(diffEqObj + diffOptObj).toBeGreaterThan(0);

    // Optimisé limite les changements de matériel comparé aux deux autres
    expect(opt.changementsMaterielTotal!).toBeLessThanOrEqual(eq.changementsMaterielTotal!);

    // Orienté objectif place la priorité n°1 ('Dos') en tête sur les jours haut du corps et renforce son volume
    const upperObjDay = obj.days.find((d) =>
      d.exercices.some((e) => e.categorie === 'Dos'),
    )!;
    expect(upperObjDay.exercices[0].categorie).toBe('Dos');

    const dosVolObj =
      obj.volumeHebdoParMuscle.find((v) => v.muscle === 'Dos')?.series ?? 0;
    const dosVolOpt =
      opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Dos')?.series ?? 0;
    expect(dosVolObj).toBeGreaterThanOrEqual(dosVolOpt);
  });

  it('gère les salles très limitées et signale clairement les groupes non couverts sans inventer de remplacement', () => {
    const profileHome: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'debutant',
      objectifPrincipal: 'remise_en_forme',
      objectifs: ['remise_en_forme'],
      seancesParSemaine: 3,
      sallePrefereeId: HOME_DUMBBELL_GYM.id,
      dureeMaxSeanceMin: 45,
    };

    const allowedHome = new Set(getSalleEffectiveMateriels(HOME_DUMBBELL_GYM));
    const optsHome = generateThreeProgrammes(profileHome, [HOME_DUMBBELL_GYM], DEFAULT_PREFS);
    for (const option of optsHome) {
      for (const ex of getAllExercises(option)) {
        const catItem = EXERCICES_BY_ID.get(ex.exerciceId)!;
        expect(canPerformExerciseInSalle(catItem, allowedHome)).toBe(true);
      }
      for (const day of option.days) {
        if (day.exercices.length > 0) {
          expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profileHome.dureeMaxSeanceMin + 5);
        }
      }
    }

    // Salle poids du corps uniquement avec limitations combinées -> ne doit ni inventer hors matériel ni contourner les limitations
    const profileBW: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'debutant',
      objectifPrincipal: 'remise_en_forme',
      objectifs: ['remise_en_forme'],
      seancesParSemaine: 2,
      sallePrefereeId: BODYWEIGHT_ONLY_GYM.id,
      limitations: ['epaules', 'genoux', 'bas_du_dos'],
      dureeMaxSeanceMin: 45,
    };

    const allowedBW = new Set(getSalleEffectiveMateriels(BODYWEIGHT_ONLY_GYM));
    const optsBW = generateThreeProgrammes(profileBW, [BODYWEIGHT_ONLY_GYM], DEFAULT_PREFS);
    for (const option of optsBW) {
      expect(option.mentionNonMedicale).toBe(NON_MEDICAL_SAFETY_DISCLAIMER);
      expect((option.musclesLimites ?? []).length).toBeGreaterThan(0);

      for (const ex of getAllExercises(option)) {
        const catItem = EXERCICES_BY_ID.get(ex.exerciceId)!;
        expect(canPerformExerciseInSalle(catItem, allowedBW)).toBe(true);
        const safety = assessExerciseSafety(catItem, profileBW.limitations);
        expect(safety.verdict).toBe('compatible');
      }
    }
  });

  it('conserve strictement le filtre de sécurité de l’étape 2 sur les 3 stratégies et isole les validations individuelles prudence', () => {
    const limitations: PhysicalLimitation[] = ['genoux', 'bas_du_dos', 'epaules'];

    // Trouve un exercice classé Prudence et un exercice classé Incompatible
    const cautionEx = EXERCICES_CATALOG.find(
      (ex) => assessExerciseSafety(ex, limitations).verdict === 'prudence',
    )!;
    const incompatibleEx = EXERCICES_CATALOG.find(
      (ex) => assessExerciseSafety(ex, limitations).verdict === 'incompatible',
    )!;

    expect(cautionEx).toBeDefined();
    expect(incompatibleEx).toBeDefined();

    // Même si l'utilisateur tente de mettre un exercice incompatible en favori ET dans validatedCautionExerciseIds,
    // il reste strictement bloqué. La validation individuelle d'un exercice prudence n'autorise aucun autre exercice prudence.
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse', 'force'],
      prioritesMusculaires: ['Cuisses & Fessiers', 'Épaules'],
      seancesParSemaine: 5,
      sallePrefereeId: FULL_GYM.id,
      limitations,
      exercicesFavorisIds: [cautionEx.id, incompatibleEx.id],
      validatedCautionExerciseIds: [cautionEx.id, incompatibleEx.id],
      dureeMaxSeanceMin: 60,
    };

    const options = generateThreeProgrammes(profile, [FULL_GYM], DEFAULT_PREFS);
    for (const option of options) {
      expect(option.mentionNonMedicale).toBe(NON_MEDICAL_SAFETY_DISCLAIMER);
      for (const ex of getAllExercises(option)) {
        const catItem = EXERCICES_BY_ID.get(ex.exerciceId)!;
        const report = assessExerciseSafety(catItem, limitations);
        expect(report.verdict).not.toBe('incompatible');
        if (report.verdict === 'prudence') {
          expect(ex.exerciceId).toBe(cautionEx.id);
        }
      }
    }
  });
});

describe('Lot 1 — Isolation, priorités Force & compatibilité des splits', () => {
  const LIMITED_GYM: Salle = {
    id: 4,
    nom: 'Matériel limité',
    materiels: ['Poids du corps (sol)', 'Haltères', 'Élastiques'],
  };
  const HOME_INCLINE_GYM: Salle = {
    id: 5,
    nom: 'Domicile Haltères + Banc inclinable',
    materiels: ['Poids du corps (sol)', 'Haltères', 'Banc inclinable / déclinable'],
  };

  it('classe correctement les isolations (plages de répétitions adaptées en Force et Prise de masse)', () => {
    const profileMass4: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse'],
      seancesParSemaine: 4,
      sallePrefereeId: FULL_GYM.id,
      dureeMaxSeanceMin: 60,
    };
    const optsMass = generateThreeProgrammes(profileMass4, [FULL_GYM], DEFAULT_PREFS);
    for (const opt of optsMass) {
      const isolations = getAllExercises(opt).filter((ex) =>
        /\b(lateral raise|rear lateral raise|hammer curl|biceps? curl|triceps? extension|tricep extension|leg curl|leg extension|calf raise|crunch)\b/i.test(
          ex.nom,
        ) && !/curl to shoulder press/i.test(ex.nom),
      );
      expect(isolations.length).toBeGreaterThan(0);
      for (const iso of isolations) {
        expect(iso.repetitionsMin).toBeGreaterThanOrEqual(10);
        expect(iso.repetitionsMax).toBeGreaterThanOrEqual(12);
      }
    }

    const profileForce6: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'avance',
      objectifPrincipal: 'force',
      objectifs: ['force'],
      prioritesMusculaires: [],
      seancesParSemaine: 6,
      sallePrefereeId: FULL_GYM.id,
      dureeMaxSeanceMin: 75,
    };
    const optsForce6 = generateThreeProgrammes(profileForce6, [FULL_GYM], DEFAULT_PREFS);
    const objForce6 = optsForce6.find((o) => o.strategie === 'objectif')!;
    const forceIsolations = getAllExercises(objForce6).filter((ex) =>
      /\b(lateral raise|rear lateral raise|calf raise|round arm|shrug)\b/i.test(ex.nom),
    );
    expect(forceIsolations.length).toBeGreaterThan(0);
    for (const iso of forceIsolations) {
      expect(iso.repetitionsMin).toBeGreaterThanOrEqual(6);
      expect(iso.repetitionsMax).toBeGreaterThanOrEqual(10);
    }
    const forceCompounds = getAllExercises(objForce6).filter((ex) =>
      /\b(bench press|squat|romanian deadlift|military press|row|pulldown)\b/i.test(ex.nom) &&
      !/rear delt row/i.test(ex.nom),
    );
    expect(forceCompounds.length).toBeGreaterThan(0);
    for (const comp of forceCompounds) {
      expect(comp.repetitionsMax).toBeLessThanOrEqual(6);
    }
  });

  it('conserve les priorités Pectoraux > Bras en Force 4 jours sans injecter Pectoraux dans Bas du corps', () => {
    const profileForcePrio: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'force',
      objectifs: ['force', 'endurance', 'perte_graisse'],
      prioritesMusculaires: ['Pectoraux', 'Bras'],
      seancesParSemaine: 4,
      sallePrefereeId: FULL_GYM.id,
      dureeMaxSeanceMin: 65,
    };

    const opts = generateThreeProgrammes(profileForcePrio, [FULL_GYM], DEFAULT_PREFS);
    const obj = opts.find((o) => o.strategie === 'objectif')!;

    expect(obj.equilibrePousseeTirage?.equilibre).toBe(true);

    const pecsSets = getAllExercises(obj)
      .filter((e) => e.categorie === 'Pectoraux')
      .reduce((s, e) => s + e.nombreSeries, 0);
    const bicepsSets = getAllExercises(obj)
      .filter((e) => e.musclesPrincipaux.includes('Biceps'))
      .reduce((s, e) => s + e.nombreSeries, 0);
    const tricepsSets = getAllExercises(obj)
      .filter((e) => e.musclesPrincipaux.includes('Triceps'))
      .reduce((s, e) => s + e.nombreSeries, 0);

    expect(pecsSets).toBeGreaterThan(0);
    expect(bicepsSets).toBeGreaterThan(0);
    expect(tricepsSets).toBeGreaterThan(0);

    for (const day of obj.days) {
      if (day.nom.toLowerCase().includes('bas du corps')) {
        for (const ex of day.exercices) {
          expect(['Cuisses & Fessiers', 'Mollets', 'Abdominaux']).toContain(ex.categorie);
        }
      }
    }
  });

  it('valide les 10 profils de l’audit sur les 3 stratégies (sécurité, matériel, priorités et cohérence des splits)', () => {
    const base = createDefaultUserProfile();
    const auditProfiles: Array<{ label: string; gym: Salle; profile: UserProfile }> = [
      {
        label: '1. Débutant 2j matériel limité',
        gym: LIMITED_GYM,
        profile: {
          ...base,
          niveau: 'debutant',
          seancesParSemaine: 2,
          objectifPrincipal: 'remise_en_forme',
          objectifs: ['remise_en_forme'],
          sallePrefereeId: LIMITED_GYM.id,
          dureeMaxSeanceMin: 50,
        },
      },
      {
        label: '2. Débutant 3j salle complète',
        gym: FULL_GYM,
        profile: {
          ...base,
          niveau: 'debutant',
          seancesParSemaine: 3,
          objectifPrincipal: 'remise_en_forme',
          objectifs: ['remise_en_forme'],
          sallePrefereeId: FULL_GYM.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        label: '3. Intermédiaire 4j prise de masse',
        gym: FULL_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 4,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          sallePrefereeId: FULL_GYM.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        label: '4. Intermédiaire 5j Épaules > Dos',
        gym: FULL_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 5,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          prioritesMusculaires: ['Épaules', 'Dos'],
          sallePrefereeId: FULL_GYM.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        label: '5. Confirmé 6j Force',
        gym: FULL_GYM,
        profile: {
          ...base,
          niveau: 'avance',
          seancesParSemaine: 6,
          objectifPrincipal: 'force',
          objectifs: ['force'],
          sallePrefereeId: FULL_GYM.id,
          dureeMaxSeanceMin: 75,
        },
      },
      {
        label: '6. Domicile haltères + banc',
        gym: HOME_INCLINE_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 3,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          sallePrefereeId: HOME_INCLINE_GYM.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        label: '7. Poids du corps uniquement',
        gym: BODYWEIGHT_ONLY_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 3,
          objectifPrincipal: 'perte_graisse',
          objectifs: ['perte_graisse'],
          sallePrefereeId: BODYWEIGHT_ONLY_GYM.id,
          dureeMaxSeanceMin: 45,
        },
      },
      {
        label: '8. Limitations combinées',
        gym: FULL_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 3,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          limitations: ['epaules', 'bas_du_dos', 'genoux'],
          sallePrefereeId: FULL_GYM.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        label: '9. Peu de temps (25 min max)',
        gym: FULL_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 4,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          sallePrefereeId: FULL_GYM.id,
          dureeMaxSeanceMin: 25,
        },
      },
      {
        label: '10. Objectifs multiples + Pectoraux > Bras',
        gym: FULL_GYM,
        profile: {
          ...base,
          niveau: 'avance',
          seancesParSemaine: 4,
          objectifPrincipal: 'force',
          objectifs: ['force', 'endurance', 'perte_graisse'],
          prioritesMusculaires: ['Pectoraux', 'Bras'],
          sallePrefereeId: FULL_GYM.id,
          dureeMaxSeanceMin: 65,
        },
      },
    ];

    for (const { gym, profile } of auditProfiles) {
      const allowed = new Set(getSalleEffectiveMateriels(gym));
      const opts = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      expect(opts).toHaveLength(3);

      for (const opt of opts) {
        for (const ex of getAllExercises(opt)) {
          const catItem = EXERCICES_BY_ID.get(ex.exerciceId)!;
          expect(catItem).toBeDefined();
          expect(canPerformExerciseInSalle(catItem, allowed)).toBe(true);
          expect(assessExerciseSafety(catItem, profile.limitations).verdict).toBe('compatible');
        }

        for (const day of opt.days) {
          const lowerName = day.nom.toLowerCase();
          if (lowerName.includes('bas du corps') || lowerName.includes('bas efficience')) {
            for (const ex of day.exercices) {
              expect(['Cuisses & Fessiers', 'Mollets', 'Abdominaux']).toContain(ex.categorie);
            }
          }
          if (lowerName.includes('haut du corps') || lowerName.includes('haut efficience')) {
            for (const ex of day.exercices) {
              expect(['Pectoraux', 'Dos', 'Épaules', 'Bras', 'Abdominaux']).toContain(ex.categorie);
            }
          }
        }
      }

      const objOpt = opts.find((o) => o.strategie === 'objectif')!;
      for (const prio of profile.prioritesMusculaires) {
        const directPrioSets = getAllExercises(objOpt)
          .filter((ex) => ex.categorie === prio || ex.musclesPrincipaux.includes(prio))
          .reduce((s, ex) => s + ex.nombreSeries, 0);
        expect(directPrioSets).toBeGreaterThan(0);
      }
    }
  });
});

const FULL_CATALOG_GYM: Salle = {
  id: 10,
  nom: 'Salle complète (catalogue complet)',
  materiels: SALLE_ALL_EQUIPMENT_NAMES,
};

const BAND_ONLY_GYM: Salle = {
  id: 11,
  nom: 'Élastiques uniquement',
  materiels: ['Élastiques'],
};

const LIMITED_BAND_DUMBBELL_GYM: Salle = {
  id: 12,
  nom: 'Domicile limité (Haltères + Élastiques + Sol)',
  materiels: ['Poids du corps (sol)', 'Haltères', 'Élastiques'],
};

describe('Lot 2 — Correction du biais matériel de la stratégie Optimisé', () => {
  it('dissocie les élastiques du poids du corps dans getTransitionCategory et reste rétrocompatible', () => {
    expect(getTransitionCategory('Élastique')).toBe('elastiques');
    expect(getTransitionCategory('Poids du corps')).toBe('corps');
    expect(getTransitionCategory('Barre')).toBe('barres');
    expect(getTransitionCategory('Haltères')).toBe('halteres');
    expect(getTransitionCategory('Poulie')).toBe('poulies');
    expect(getTransitionCategory('Machine guidée')).toBe('machines');

    // Rétrocompatibilité si un profil sauvegardé ne contient pas elastiquesSec
    const legacySettings = {
      pouliesSec: 45,
      barresSec: 75,
      halteresSec: 45,
      machinesSec: 35,
      corpsSec: 20,
      memeMaterielPourcent: 35,
    };
    expect(getSetupSecondsForCategory('elastiques', legacySettings)).toBeGreaterThanOrEqual(25);

    const bandItem = EXERCICES_CATALOG.find((e) => e.materiel === 'Élastique')!;
    const bwItem = EXERCICES_CATALOG.find((e) => e.materiel === 'Poids du corps')!;
    const breakdown = estimateWorkoutBreakdown(
      [
        {
          exerciceId: bandItem.id,
          nom: bandItem.nom,
          materiel: bandItem.materiel,
          ordre: 1,
          nombreSeries: 3,
          repetitionsMin: 10,
          repetitionsMax: 12,
          muscles: bandItem.muscles,
        },
        {
          exerciceId: bwItem.id,
          nom: bwItem.nom,
          materiel: bwItem.materiel,
          ordre: 2,
          nombreSeries: 3,
          repetitionsMin: 10,
          repetitionsMax: 12,
          muscles: bwItem.muscles,
        },
      ],
      90,
      DEFAULT_TRANSITION_SETTINGS,
    );
    expect(breakdown.stationSwitchesCount).toBe(1);
    expect(breakdown.byCategoryStationCount.elastiques).toBe(1);
    expect(breakdown.byCategoryStationCount.corps).toBe(1);
  });

  it('privilégie barres/haltères/machines/poulies en salle complète pour Force (6 jours) sans élastiques ni figures acrobatiques', () => {
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'avance',
      objectifPrincipal: 'force',
      objectifs: ['force'],
      seancesParSemaine: 6,
      sallePrefereeId: FULL_CATALOG_GYM.id,
      dureeMaxSeanceMin: 75,
    };

    const [eq, opt, obj] = generateThreeProgrammes(profile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const optExercises = getAllExercises(opt);

    const loadableCats = new Set(['barres', 'halteres', 'machines', 'poulies']);
    const loadableCount = optExercises.filter((e) =>
      loadableCats.has(getTransitionCategory(e.materiel)),
    ).length;
    const bandCount = optExercises.filter(
      (e) => getTransitionCategory(e.materiel) === 'elastiques',
    ).length;

    expect(bandCount).toBe(0);
    expect(loadableCount).toBe(optExercises.length);
    for (const ex of optExercises) {
      expect(ex.nom).not.toMatch(/push-up \(wall\)|korean dip|muscle[- ]?up|one hand pull/i);
    }

    expect(opt.changementsMaterielTotal!).toBeLessThanOrEqual(eq.changementsMaterielTotal!);

    // Distinction réelle entre les 3 stratégies
    const eqIds = new Set(getAllExercises(eq).map((e) => e.exerciceId));
    const optIds = new Set(optExercises.map((e) => e.exerciceId));
    const objIds = new Set(getAllExercises(obj).map((e) => e.exerciceId));
    expect([...optIds].some((id) => !eqIds.has(id))).toBe(true);
    expect([...objIds].some((id) => !optIds.has(id))).toBe(true);
  });

  it('privilégie le matériel chargeable en salle complète pour Prise de masse (4 jours) tout en optimisant les transitions', () => {
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse', 'force'],
      prioritesMusculaires: ['Pectoraux', 'Dos'],
      seancesParSemaine: 4,
      sallePrefereeId: FULL_CATALOG_GYM.id,
      dureeMaxSeanceMin: 60,
    };

    const [eq, opt, obj] = generateThreeProgrammes(profile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const optExercises = getAllExercises(opt);

    const loadableCats = new Set(['barres', 'halteres', 'machines', 'poulies']);
    const mainStrengthExercises = optExercises.filter(
      (e) => e.categorie !== 'Abdominaux' && e.categorie !== 'Cardio',
    );
    const mainLoadableCount = mainStrengthExercises.filter((e) =>
      loadableCats.has(getTransitionCategory(e.materiel)),
    ).length;

    expect(mainLoadableCount).toBe(mainStrengthExercises.length);
    expect(
      optExercises.filter((e) => getTransitionCategory(e.materiel) === 'elastiques').length,
    ).toBe(0);
    for (const ex of optExercises) {
      expect(ex.nom).not.toMatch(/push-up \(wall\)|korean dip|muscle[- ]?up|band bench press/i);
    }

    expect(opt.changementsMaterielTotal!).toBeLessThanOrEqual(eq.changementsMaterielTotal!);
    expect(opt.changementsMaterielTotal!).toBeLessThanOrEqual(obj.changementsMaterielTotal!);
  });

  it('reste adapté à un débutant avec matériel limité sans figures avancées ni contournement', () => {
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'debutant',
      objectifPrincipal: 'remise_en_forme',
      objectifs: ['remise_en_forme'],
      seancesParSemaine: 3,
      sallePrefereeId: LIMITED_BAND_DUMBBELL_GYM.id,
      dureeMaxSeanceMin: 50,
    };

    const allowed = new Set(getSalleEffectiveMateriels(LIMITED_BAND_DUMBBELL_GYM));
    const opts = generateThreeProgrammes(profile, [LIMITED_BAND_DUMBBELL_GYM], DEFAULT_PREFS);
    const opt = opts.find((o) => o.strategie === 'optimise')!;
    const exercises = getAllExercises(opt);

    expect(exercises.length).toBeGreaterThan(0);
    expect(exercises.some((e) => getTransitionCategory(e.materiel) === 'halteres')).toBe(true);

    for (const ex of exercises) {
      const catItem = EXERCICES_BY_ID.get(ex.exerciceId)!;
      expect(canPerformExerciseInSalle(catItem, allowed)).toBe(true);
      expect(ex.nom).not.toMatch(/korean dip|muscle[- ]?up|front lever|back lever|handstand/i);
    }
  });

  it('ne pénalise pas une salle équipée uniquement d’élastiques ni une salle poids du corps seul', () => {
    const bandProfile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse'],
      seancesParSemaine: 3,
      sallePrefereeId: BAND_ONLY_GYM.id,
      dureeMaxSeanceMin: 50,
    };

    const allowedBand = new Set(getSalleEffectiveMateriels(BAND_ONLY_GYM));
    const bandOpts = generateThreeProgrammes(bandProfile, [BAND_ONLY_GYM], DEFAULT_PREFS);
    const bandOpt = bandOpts.find((o) => o.strategie === 'optimise')!;
    const bandExercises = getAllExercises(bandOpt);
    expect(bandExercises.length).toBeGreaterThanOrEqual(10);
    for (const ex of bandExercises) {
      expect(ex.materiel).toBe('Élastique');
      expect(canPerformExerciseInSalle(EXERCICES_BY_ID.get(ex.exerciceId)!, allowedBand)).toBe(true);
    }

    const bwProfile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'perte_graisse',
      objectifs: ['perte_graisse'],
      seancesParSemaine: 3,
      sallePrefereeId: BODYWEIGHT_ONLY_GYM.id,
      dureeMaxSeanceMin: 45,
    };

    const allowedBw = new Set(getSalleEffectiveMateriels(BODYWEIGHT_ONLY_GYM));
    const bwOpts = generateThreeProgrammes(bwProfile, [BODYWEIGHT_ONLY_GYM], DEFAULT_PREFS);
    const bwOpt = bwOpts.find((o) => o.strategie === 'optimise')!;
    const bwExercises = getAllExercises(bwOpt);
    expect(bwExercises.length).toBeGreaterThanOrEqual(8);
    for (const ex of bwExercises) {
      expect(canPerformExerciseInSalle(EXERCICES_BY_ID.get(ex.exerciceId)!, allowedBw)).toBe(true);
    }
  });

  it('respecte strictement les limitations physiques combinées sur Optimisé et accepte élastiques/poids du corps quand seuls compatibles', () => {
    const profile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse'],
      limitations: ['epaules', 'bas_du_dos', 'genoux', 'poignets_coudes'],
      seancesParSemaine: 3,
      sallePrefereeId: FULL_CATALOG_GYM.id,
      dureeMaxSeanceMin: 55,
    };

    const allowed = new Set(getSalleEffectiveMateriels(FULL_CATALOG_GYM));
    const opts = generateThreeProgrammes(profile, [FULL_CATALOG_GYM], DEFAULT_PREFS);

    for (const opt of opts) {
      for (const ex of getAllExercises(opt)) {
        const catItem = EXERCICES_BY_ID.get(ex.exerciceId)!;
        expect(canPerformExerciseInSalle(catItem, allowed)).toBe(true);
        expect(assessExerciseSafety(catItem, profile.limitations).verdict).toBe('compatible');
      }
    }
  });
});

describe('Lot 4 — Prise en compte cohérente des objectifs secondaires et tertiaires', () => {
  const getIsoExercises = (opt: GeneratedProgrammeOption) =>
    getAllExercises(opt).filter((e) => {
      const n = e.nom.toLowerCase();
      return (
        e.categorie !== 'Cardio' &&
        (e.categorie === 'Bras' ||
          /curl|lateral raise|pushdown|extension|fly|calf/.test(n)) &&
        !/bench press|squat|deadlift|row|pulldown/.test(n)
      );
    });

  const assertCommonInvariants = (
    opts: GeneratedProgrammeOption[],
    profile: UserProfile,
    gym: Salle,
  ) => {
    expect(opts).toHaveLength(3);
    const allowed = new Set(getSalleEffectiveMateriels(gym));
    for (const opt of opts) {
      expect(opt.objectifsUtilises).toEqual(profile.objectifs);
      for (const day of opt.days) {
        expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
        for (const ex of day.exercices) {
          expect(ex.nombreSeries).toBeGreaterThanOrEqual(2);
          expect(ex.repetitionsMin).toBeGreaterThanOrEqual(3);
          expect(ex.repetitionsMax).toBeGreaterThan(ex.repetitionsMin);
          const catItem = EXERCICES_BY_ID.get(ex.exerciceId)!;
          expect(canPerformExerciseInSalle(catItem, allowed)).toBe(true);
          expect(assessExerciseSafety(catItem, profile.limitations).verdict).toBe('compatible');
        }
      }
      for (const prio of profile.prioritesMusculaires) {
        const covered = getAllExercises(opt).some(
          (ex) => ex.categorie === prio || ex.musclesPrincipaux.includes(prio),
        );
        expect(covered).toBe(true);
      }
    }

    // Les 3 stratégies restent réellement distinctes
    const [eq, opt, obj] = opts;
    const eqIds = new Set(getAllExercises(eq).map((e) => e.exerciceId));
    const optIds = new Set(getAllExercises(opt).map((e) => e.exerciceId));
    const objIds = new Set(getAllExercises(obj).map((e) => e.exerciceId));
    expect([...optIds].some((id) => !eqIds.has(id))).toBe(true);
    expect([...objIds].some((id) => !optIds.has(id))).toBe(true);
    expect(opt.changementsMaterielTotal!).toBeLessThanOrEqual(eq.changementsMaterielTotal!);
  };

  it('1. Force > Prise de masse > Endurance : préserve la dominance Force tout en intégrant M2 et E3 sur les 3 stratégies', () => {
    const baseProfile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'force',
      objectifs: ['force'],
      prioritesMusculaires: ['Pectoraux', 'Dos'],
      seancesParSemaine: 4,
      sallePrefereeId: FULL_CATALOG_GYM.id,
      dureeMaxSeanceMin: 65,
    };
    const twoGoalProfile: UserProfile = {
      ...baseProfile,
      objectifs: ['force', 'prise_masse'],
    };
    const threeGoalProfile: UserProfile = {
      ...baseProfile,
      objectifs: ['force', 'prise_masse', 'endurance'],
    };

    const singleOpts = generateThreeProgrammes(baseProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const twoOpts = generateThreeProgrammes(twoGoalProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const threeOpts = generateThreeProgrammes(threeGoalProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);

    assertCommonInvariants(singleOpts, baseProfile, FULL_CATALOG_GYM);
    assertCommonInvariants(threeOpts, threeGoalProfile, FULL_CATALOG_GYM);

    // Le profil enregistré n'a pas été modifié
    expect(threeGoalProfile.objectifPrincipal).toBe('force');
    expect(threeGoalProfile.objectifs).toEqual(['force', 'prise_masse', 'endurance']);

    for (let i = 0; i < 3; i++) {
      const s1 = singleOpts[i];
      const s2 = twoOpts[i];
      const s3 = threeOpts[i];

      // Dominance de Force sur les composés principaux et les repos
      expect(s3.reposSec).toBeGreaterThanOrEqual(115);
      expect(s3.days[0].exercices[0].repetitionsMax).toBeLessThanOrEqual(7);

      // Hiérarchie cohérente des repos : Force seul > Force+Masse > Force+Masse+Endurance
      expect(s2.reposSec).toBeLessThan(s1.reposSec);
      expect(s3.reposSec).toBeLessThan(s2.reposSec);

      // L'objectif secondaire Masse relève les répétitions d'isolation et le tertiaire Endurance nuance encore légèrement
      const iso1 = getIsoExercises(s1)[0];
      const iso2 = getIsoExercises(s2)[0];
      const iso3 = getIsoExercises(s3)[0];
      expect(iso2.repetitionsMax).toBeGreaterThan(iso1.repetitionsMax);
      expect(iso3.repetitionsMax).toBeGreaterThanOrEqual(iso2.repetitionsMax);
    }

    // Sur Orienté objectif, Masse secondaire conserve davantage de volume d'accessoires que Force seul
    const objSingleSets = getAllExercises(singleOpts[2]).reduce((a, e) => a + e.nombreSeries, 0);
    const objThreeSets = getAllExercises(threeOpts[2]).reduce((a, e) => a + e.nombreSeries, 0);
    expect(objThreeSets).toBeGreaterThan(objSingleSets);
  });

  it('2. Prise de masse > Force > Perte de graisse : garde l’hypertrophie dominante avec biais force (M+F) puis finition métabolique (G)', () => {
    const baseProfile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse'],
      prioritesMusculaires: ['Pectoraux', 'Dos'],
      seancesParSemaine: 4,
      sallePrefereeId: FULL_CATALOG_GYM.id,
      dureeMaxSeanceMin: 65,
    };
    const twoGoalProfile: UserProfile = {
      ...baseProfile,
      objectifs: ['prise_masse', 'force'],
    };
    const threeGoalProfile: UserProfile = {
      ...baseProfile,
      objectifs: ['prise_masse', 'force', 'perte_graisse'],
    };

    const singleOpts = generateThreeProgrammes(baseProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const twoOpts = generateThreeProgrammes(twoGoalProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const threeOpts = generateThreeProgrammes(threeGoalProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);

    assertCommonInvariants(threeOpts, threeGoalProfile, FULL_CATALOG_GYM);

    for (let i = 0; i < 3; i++) {
      const s1 = singleOpts[i];
      const s2 = twoOpts[i];
      const s3 = threeOpts[i];

      // Masse reste dominante : pas de dérive cardio excessif ni repos trop courts
      expect(s3.reposSec).toBeGreaterThanOrEqual(85);
      expect(s3.reposSec).toBeLessThanOrEqual(115);

      // Force en secondaire augmente le repos par rapport à Masse seul ; Perte de graisse en tertiaire le modère de 5s
      expect(s2.reposSec).toBeGreaterThan(s1.reposSec);
      expect(s3.reposSec).toBeLessThan(s2.reposSec);
      expect(s3.reposSec).toBeGreaterThanOrEqual(s1.reposSec);

      // Force en secondaire abaisse la plage de reps sur les premiers composés ; Perte de graisse tertiaire ajoute un finisher cardio mesuré
      expect(s2.days[0].exercices[0].repetitionsMin).toBeLessThanOrEqual(
        s1.days[0].exercices[0].repetitionsMin,
      );
      expect(getAllExercises(s1).some((e) => e.categorie === 'Cardio')).toBe(false);
      expect(getAllExercises(s3).some((e) => e.categorie === 'Cardio')).toBe(true);
    }
  });

  it('3. Perte de graisse > Endurance > Force : préserve la dominante métabolique tout en intégrant Endurance puis Force sur les 3 stratégies', () => {
    const baseProfile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'perte_graisse',
      objectifs: ['perte_graisse'],
      prioritesMusculaires: ['Pectoraux', 'Dos'],
      seancesParSemaine: 4,
      sallePrefereeId: FULL_CATALOG_GYM.id,
      dureeMaxSeanceMin: 60,
    };
    const twoGoalProfile: UserProfile = {
      ...baseProfile,
      objectifs: ['perte_graisse', 'endurance'],
    };
    const threeGoalProfile: UserProfile = {
      ...baseProfile,
      objectifs: ['perte_graisse', 'endurance', 'force'],
    };

    const singleOpts = generateThreeProgrammes(baseProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const twoOpts = generateThreeProgrammes(twoGoalProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const threeOpts = generateThreeProgrammes(threeGoalProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);

    assertCommonInvariants(threeOpts, threeGoalProfile, FULL_CATALOG_GYM);

    for (let i = 0; i < 3; i++) {
      const s1 = singleOpts[i];
      const s2 = twoOpts[i];
      const s3 = threeOpts[i];

      // Repos reste métabolique (<= 65s) : Force tertiaire ne prend jamais le dessus
      expect(s3.reposSec).toBeLessThanOrEqual(65);
      expect(s2.reposSec).toBeLessThan(s1.reposSec);
      expect(s3.reposSec).toBeGreaterThan(s2.reposSec);
      expect(s3.reposSec).toBeLessThanOrEqual(s1.reposSec);

      // Endurance secondaire augmente les répétitions par rapport à Perte de graisse seul
      expect(s2.days[0].exercices[0].repetitionsMax).toBeGreaterThan(
        s1.days[0].exercices[0].repetitionsMax,
      );
      // Force tertiaire ramène les composés principaux en plage plus tonique (9-12) tout en gardant les isolations hautes (Endurance)
      expect(s3.days[0].exercices[0].repetitionsMax).toBeLessThan(
        s2.days[0].exercices[0].repetitionsMax,
      );
      expect(getIsoExercises(s3)[0].repetitionsMax).toBeGreaterThan(
        s3.days[0].exercices[0].repetitionsMax,
      );
      expect(getAllExercises(s3).some((e) => e.categorie === 'Cardio')).toBe(true);
    }
  });

  it('4. Endurance > Prise de masse > Force : conserve la signature endurance sans glisser vers des repos force', () => {
    const baseProfile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire',
      objectifPrincipal: 'endurance',
      objectifs: ['endurance'],
      prioritesMusculaires: ['Pectoraux', 'Dos'],
      seancesParSemaine: 4,
      sallePrefereeId: FULL_CATALOG_GYM.id,
      dureeMaxSeanceMin: 60,
    };
    const twoGoalProfile: UserProfile = {
      ...baseProfile,
      objectifs: ['endurance', 'prise_masse'],
    };
    const threeGoalProfile: UserProfile = {
      ...baseProfile,
      objectifs: ['endurance', 'prise_masse', 'force'],
    };

    const singleOpts = generateThreeProgrammes(baseProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const twoOpts = generateThreeProgrammes(twoGoalProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
    const threeOpts = generateThreeProgrammes(threeGoalProfile, [FULL_CATALOG_GYM], DEFAULT_PREFS);

    assertCommonInvariants(threeOpts, threeGoalProfile, FULL_CATALOG_GYM);

    for (let i = 0; i < 3; i++) {
      const s1 = singleOpts[i];
      const s2 = twoOpts[i];
      const s3 = threeOpts[i];

      // Endurance reste dominante : repos <= 65s, jamais 90-150s
      expect(s3.reposSec).toBeLessThanOrEqual(65);
      expect(s2.reposSec).toBeGreaterThan(s1.reposSec);
      expect(s3.reposSec).toBeGreaterThan(s2.reposSec);

      // Répétitions graduellement modulées sans contradiction : seul (15-20) > Masse (12-15) > Masse+Force (10-13) sur le 1er composé
      expect(s1.days[0].exercices[0].repetitionsMax).toBeGreaterThan(
        s2.days[0].exercices[0].repetitionsMax,
      );
      expect(s2.days[0].exercices[0].repetitionsMax).toBeGreaterThan(
        s3.days[0].exercices[0].repetitionsMax,
      );
      // Les isolations restent orientées endurance (>= 15 reps max)
      expect(getIsoExercises(s3)[0].repetitionsMax).toBeGreaterThanOrEqual(15);
    }
  });

  it('5. Objectif principal seul : fonctionne proprement pour chaque objectif et respecte limitations + matériel limité sans faux avertissement cardio', () => {
    const goals: Array<UserProfile['objectifPrincipal']> = [
      'force',
      'prise_masse',
      'perte_graisse',
      'endurance',
    ];

    for (const g of goals) {
      const profile: UserProfile = {
        ...createDefaultUserProfile(),
        niveau: 'intermediaire',
        objectifPrincipal: g,
        objectifs: [g],
        prioritesMusculaires: ['Dos', 'Pectoraux'],
        seancesParSemaine: 3,
        sallePrefereeId: FULL_CATALOG_GYM.id,
        dureeMaxSeanceMin: 60,
      };
      const opts = generateThreeProgrammes(profile, [FULL_CATALOG_GYM], DEFAULT_PREFS);
      assertCommonInvariants(opts, profile, FULL_CATALOG_GYM);
      expect(opts[0].rationale).not.toContain('hiérarchie :');
    }

    // Matériel limité sans machine cardio + limitations : aucun contournement ni faux avertissement cardio
    const limitedProfile: UserProfile = {
      ...createDefaultUserProfile(),
      niveau: 'debutant',
      objectifPrincipal: 'prise_masse',
      objectifs: ['prise_masse', 'force', 'perte_graisse'],
      limitations: ['bas_du_dos', 'genoux'],
      prioritesMusculaires: ['Pectoraux', 'Dos'],
      seancesParSemaine: 3,
      sallePrefereeId: LIMITED_BAND_DUMBBELL_GYM.id,
      dureeMaxSeanceMin: 50,
    };
    const limitedOpts = generateThreeProgrammes(
      limitedProfile,
      [LIMITED_BAND_DUMBBELL_GYM],
      DEFAULT_PREFS,
    );
    const allowedLimited = new Set(getSalleEffectiveMateriels(LIMITED_BAND_DUMBBELL_GYM));
    for (const opt of limitedOpts) {
      expect(opt.objectifsUtilises).toEqual(['prise_masse', 'force', 'perte_graisse']);
      expect(opt.musclesLimites?.some((m) => m.groupe === 'Cardio')).toBeFalsy();
      for (const ex of getAllExercises(opt)) {
        const catItem = EXERCICES_BY_ID.get(ex.exerciceId)!;
        expect(canPerformExerciseInSalle(catItem, allowedLimited)).toBe(true);
        expect(assessExerciseSafety(catItem, limitedProfile.limitations).verdict).toBe('compatible');
      }
    }
  });
});

describe('Lot 5 — Couverture musculaire, volume, récupération et durée des séances', () => {
  const HOME_INCLINE_GYM_L5: Salle = {
    id: 21,
    nom: 'Domicile Haltères + Banc inclinable',
    materiels: ['Poids du corps (sol)', 'Haltères', 'Banc inclinable / déclinable'],
  };
  const LIMITED_GYM_L5: Salle = {
    id: 22,
    nom: 'Matériel limité',
    materiels: ['Poids du corps (sol)', 'Haltères', 'Élastiques'],
  };

  function buildAuditProfiles(): Array<{ name: string; gym: Salle; profile: UserProfile }> {
    const base = createDefaultUserProfile();
    return [
      {
        name: '1. Débutant 2j matériel limité',
        gym: LIMITED_GYM_L5,
        profile: {
          ...base,
          niveau: 'debutant',
          seancesParSemaine: 2,
          objectifPrincipal: 'remise_en_forme',
          objectifs: ['remise_en_forme'],
          sallePrefereeId: LIMITED_GYM_L5.id,
          dureeMaxSeanceMin: 50,
        },
      },
      {
        name: '2. Débutant 3j salle complète',
        gym: FULL_CATALOG_GYM,
        profile: {
          ...base,
          niveau: 'debutant',
          seancesParSemaine: 3,
          objectifPrincipal: 'remise_en_forme',
          objectifs: ['remise_en_forme'],
          sallePrefereeId: FULL_CATALOG_GYM.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        name: '3. Intermédiaire 4j prise de masse',
        gym: FULL_CATALOG_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 4,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          sallePrefereeId: FULL_CATALOG_GYM.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        name: '4. Intermédiaire 5j Épaules > Dos',
        gym: FULL_CATALOG_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 5,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          prioritesMusculaires: ['Épaules', 'Dos'],
          sallePrefereeId: FULL_CATALOG_GYM.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        name: '5. Confirmé 6j Force',
        gym: FULL_CATALOG_GYM,
        profile: {
          ...base,
          niveau: 'avance',
          seancesParSemaine: 6,
          objectifPrincipal: 'force',
          objectifs: ['force'],
          sallePrefereeId: FULL_CATALOG_GYM.id,
          dureeMaxSeanceMin: 75,
        },
      },
      {
        name: '6. Domicile haltères + banc',
        gym: HOME_INCLINE_GYM_L5,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 3,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          sallePrefereeId: HOME_INCLINE_GYM_L5.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        name: '7. Poids du corps uniquement',
        gym: BODYWEIGHT_ONLY_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 3,
          objectifPrincipal: 'perte_graisse',
          objectifs: ['perte_graisse'],
          sallePrefereeId: BODYWEIGHT_ONLY_GYM.id,
          dureeMaxSeanceMin: 45,
        },
      },
      {
        name: '8. Limitations combinées',
        gym: FULL_CATALOG_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 3,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          limitations: ['epaules', 'bas_du_dos', 'genoux'],
          sallePrefereeId: FULL_CATALOG_GYM.id,
          dureeMaxSeanceMin: 60,
        },
      },
      {
        name: '9. Peu de temps (25 min max)',
        gym: FULL_CATALOG_GYM,
        profile: {
          ...base,
          niveau: 'intermediaire',
          seancesParSemaine: 4,
          objectifPrincipal: 'prise_masse',
          objectifs: ['prise_masse'],
          sallePrefereeId: FULL_CATALOG_GYM.id,
          dureeMaxSeanceMin: 25,
        },
      },
      {
        name: '10. Objectifs multiples + Pectoraux > Bras',
        gym: FULL_CATALOG_GYM,
        profile: {
          ...base,
          niveau: 'avance',
          seancesParSemaine: 4,
          objectifPrincipal: 'force',
          objectifs: ['force', 'endurance', 'perte_graisse'],
          prioritesMusculaires: ['Pectoraux', 'Bras'],
          sallePrefereeId: FULL_CATALOG_GYM.id,
          dureeMaxSeanceMin: 65,
        },
      },
    ];
  }

  it('respecte strictement dureeMaxSeanceMin, la cohérence des repos, la séparation direct/indirect et l’absence de doublons sur les 10 profils × 3 stratégies', () => {
    const profiles = buildAuditProfiles();

    for (const { gym, profile } of profiles) {
      const opts = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      expect(opts).toHaveLength(3);

      for (const opt of opts) {
        // 1. Respect strict de dureeMaxSeanceMin (jamais +1 min de dépassement)
        for (const day of opt.days) {
          expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
          // Repos cohérent avec l'objectif principal (pas de compression artificielle)
          if (profile.objectifPrincipal === 'force') {
            expect(day.reposSec).toBeGreaterThanOrEqual(115);
          } else if (profile.objectifPrincipal === 'prise_masse') {
            expect(day.reposSec).toBeGreaterThanOrEqual(75);
          } else if (profile.objectifPrincipal === 'perte_graisse') {
            expect(day.reposSec).toBeGreaterThanOrEqual(45);
          } else if (profile.objectifPrincipal === 'remise_en_forme') {
            expect(day.reposSec).toBeGreaterThanOrEqual(60);
          }
        }

        // 2. Zéro doublon hebdomadaire d'exercice
        const weekIds = getAllExercises(opt).map((e) => e.exerciceId);
        expect(new Set(weekIds).size).toBe(weekIds.length);

        // 3. Distinction stricte direct (principal) vs indirect (secondaire)
        const expectedDirect = new Map<string, number>();
        const expectedIndirect = new Map<string, number>();
        for (const ex of getAllExercises(opt)) {
          const item = EXERCICES_BY_ID.get(ex.exerciceId)!;
          const principals = Array.from(
            new Set(item.muscles.filter((m) => m.role === 'principal').map((m) => m.muscle)),
          );
          const targets = principals.length > 0 ? principals : [ex.categorie];
          for (const m of targets) {
            expectedDirect.set(m, (expectedDirect.get(m) ?? 0) + ex.nombreSeries);
          }
          const secs = Array.from(
            new Set(
              item.muscles
                .filter((m) => m.role === 'secondaire' && !targets.includes(m.muscle))
                .map((m) => m.muscle),
            ),
          );
          for (const m of secs) {
            expectedIndirect.set(m, (expectedIndirect.get(m) ?? 0) + ex.nombreSeries);
          }
        }

        for (const vol of opt.volumeHebdoParMuscle) {
          expect(vol.series).toBe(vol.seriesDirectes);
          expect(vol.seriesDirectes).toBe(expectedDirect.get(vol.muscle) ?? 0);
          expect(vol.seriesIndirectes).toBe(expectedIndirect.get(vol.muscle) ?? 0);
        }
      }
    }
  });

  it('distingue Ischio-jambiers des Fessiers et équilibre Quadriceps / Ischios / Fessiers sans Power Clean parasite', () => {
    const profiles = buildAuditProfiles();
    for (const idx of [2, 3, 4]) {
      const { gym, profile } = profiles[idx];
      const opts = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      for (const opt of opts) {
        const quads = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Quadriceps')?.seriesDirectes ?? 0;
        const hams = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Ischio-jambiers')?.seriesDirectes ?? 0;
        const glutes = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Fessiers')?.seriesDirectes ?? 0;

        expect(quads).toBeGreaterThanOrEqual(6);
        expect(hams).toBeGreaterThanOrEqual(6);
        expect(glutes).toBeGreaterThanOrEqual(3);

        // Vérifie que les séries directes d'Ischio-jambiers proviennent bien d'exercices à Ischio-jambiers principal
        const trueHamsSets = getAllExercises(opt)
          .filter((ex) =>
            EXERCICES_BY_ID.get(ex.exerciceId)!.muscles.some(
              (m) => m.role === 'principal' && m.muscle === 'Ischio-jambiers',
            ),
          )
          .reduce((s, ex) => s + ex.nombreSeries, 0);
        expect(hams).toBe(trueHamsSets);
        expect(getAllExercises(opt).some((e) => /power clean/i.test(e.nom))).toBe(false);
      }
    }
  });

  it('couvre indirectement les Épaules au poids du corps sans barre ni faux avertissement d’absence totale', () => {
    const { gym, profile } = buildAuditProfiles()[6]; // Profil 7 poids du corps uniquement
    const opts = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

    for (const opt of opts) {
      const shouldersVol = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Épaules');
      expect(shouldersVol).toBeDefined();
      expect(shouldersVol!.seriesDirectes).toBe(0);
      expect(shouldersVol!.seriesIndirectes).toBeGreaterThanOrEqual(12);
      expect(opt.musclesLimites?.some((m) => m.groupe === 'Épaules')).toBeFalsy();
      expect(opt.avertissements.some((a) => a.includes('Sollicitation indirecte') && a.includes('Épaules'))).toBe(true);
    }
  });

  it('gère les limitations combinées (épaules, lombaires, genoux) par réallocation sûre et sans doublon', () => {
    const { gym, profile } = buildAuditProfiles()[7]; // Profil 8 limitations combinées
    const opts = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

    for (const opt of opts) {
      expect(opt.days.every((d) => d.exercices.length >= 4)).toBe(true);
      const ids = getAllExercises(opt).map((e) => e.exerciceId);
      expect(new Set(ids).size).toBe(ids.length);
      for (const ex of getAllExercises(opt)) {
        const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
        expect(assessExerciseSafety(cat, profile.limitations).verdict).toBe('compatible');
      }
      expect((opt.musclesLimites ?? []).map((m) => m.groupe)).toEqual(
        expect.arrayContaining(['Pectoraux', 'Épaules']),
      );
    }
  });

  it('respecte le plafond 25 minutes sans sacrifier les repos et évite les chevauchements de récupération à 5 et 6 jours', () => {
    const profiles = buildAuditProfiles();
    const p25 = profiles[8];
    for (const opt of generateThreeProgrammes(p25.profile, [p25.gym], DEFAULT_PREFS)) {
      for (const d of opt.days) {
        expect(d.dureeEstimeeMin).toBeLessThanOrEqual(25);
        expect(d.reposSec).toBeGreaterThanOrEqual(80);
      }
    }

    const p5 = profiles[3]; // 5 jours
    for (const opt of generateThreeProgrammes(p5.profile, [p5.gym], DEFAULT_PREFS)) {
      const days = opt.days.map((d) => d.jour);
      expect(days).not.toEqual(['Lun', 'Mar', 'Mer', 'Jeu', 'Ven']);
      expect(days).toHaveLength(5);
      expect(opt.avertissements.some((a) => a.includes('Récupération adaptable'))).toBe(false);
    }

    const p6 = profiles[4]; // 6 jours Force
    for (const opt of generateThreeProgrammes(p6.profile, [p6.gym], DEFAULT_PREFS)) {
      expect(opt.avertissements.some((a) => a.includes('Récupération adaptable'))).toBe(false);
      const biceps = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Biceps')?.seriesDirectes ?? 0;
      const triceps = opt.volumeHebdoParMuscle.find((v) => v.muscle === 'Triceps')?.seriesDirectes ?? 0;
      expect(biceps).toBeGreaterThanOrEqual(4);
      expect(triceps).toBeGreaterThanOrEqual(6);
    }
  });

  it('préserve l’équilibre poussée/tirage et l’ensemble des 1 324 exercices/IDs du catalogue', () => {
    expect(EXERCICES_CATALOG).toHaveLength(1324);
    expect(EXERCICES_BY_ID.size).toBe(1324);

    const p10 = buildAuditProfiles()[9];
    for (const opt of generateThreeProgrammes(p10.profile, [p10.gym], DEFAULT_PREFS)) {
      expect(opt.equilibrePousseeTirage?.equilibre).toBe(true);
    }
  });

  it('respecte strictement totalSec <= dureeMaxSeanceMin * 60 (aucune tolérance +29s) sur les 10 profils × 3 stratégies', () => {
    const profiles = buildAuditProfiles();

    for (const { gym, profile } of profiles) {
      const transitions = getEffectiveTransitionSettings(gym, DEFAULT_PREFS);
      const maxAllowedSec = profile.dureeMaxSeanceMin * 60;
      const opts = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);

      for (const opt of opts) {
        for (const day of opt.days) {
          const breakdown = estimateWorkoutBreakdown(
            day.exercices.map((ex) => ({
              ...ex,
              muscles: EXERCICES_BY_ID.get(ex.exerciceId)?.muscles ?? [],
            })),
            day.reposSec,
            transitions,
            { salle: gym },
          );
          expect(breakdown.totalSec).toBeLessThanOrEqual(maxAllowedSec);
          expect(day.dureeEstimeeMin).toBeLessThanOrEqual(profile.dureeMaxSeanceMin);
        }
      }
    }

    // Cas explicite 25 min -> strictement <= 1 500 secondes sur chaque séance des 3 stratégies
    const p25 = profiles[8];
    const transitions25 = getEffectiveTransitionSettings(p25.gym, DEFAULT_PREFS);
    for (const opt of generateThreeProgrammes(p25.profile, [p25.gym], DEFAULT_PREFS)) {
      for (const day of opt.days) {
        const breakdown = estimateWorkoutBreakdown(
          day.exercices.map((ex) => ({
            ...ex,
            muscles: EXERCICES_BY_ID.get(ex.exerciceId)?.muscles ?? [],
          })),
          day.reposSec,
          transitions25,
          { salle: p25.gym },
        );
        expect(breakdown.totalSec).toBeLessThanOrEqual(1500);
      }
    }
  });

  it('ne réduit jamais aucun temps de repos sous son minimum prescrit (dont 80s en Optimisé Prise de masse)', () => {
    const profiles = buildAuditProfiles();
    const minPrescriptionByGoal: Record<UserProfile['objectifPrincipal'], number> = {
      force: 100,
      prise_masse: 65,
      perte_graisse: 40,
      endurance: 40,
      remise_en_forme: 55,
    };

    for (const { gym, profile } of profiles) {
      const opts = generateThreeProgrammes(profile, [gym], DEFAULT_PREFS);
      const goalMin =
        profile.objectifPrincipal === 'force' && profile.niveau !== 'debutant'
          ? 115
          : minPrescriptionByGoal[profile.objectifPrincipal];

      for (const opt of opts) {
        expect(opt.reposSec).toBeGreaterThanOrEqual(goalMin);
        for (const day of opt.days) {
          // Aucune séance ne réduit day.reposSec sous le repos prescrit de la stratégie ni sous le minimum objectif
          expect(day.reposSec).toBe(opt.reposSec);
          expect(day.reposSec).toBeGreaterThanOrEqual(goalMin);
        }
      }
    }

    // Vérification ciblée : en Prise de masse seule, Optimisé prescrit exactement 80s (>= 65s minimum)
    // et ce repos de 80s est conservé même lorsque la séance est limitée à 25 min / 1 500s.
    const p25 = profiles[8];
    const opt25 = generateThreeProgrammes(p25.profile, [p25.gym], DEFAULT_PREFS).find(
      (o) => o.strategie === 'optimise',
    )!;
    expect(opt25.reposSec).toBe(80);
    for (const day of opt25.days) {
      expect(day.reposSec).toBe(80);
    }
  });
});





