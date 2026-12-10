import { describe, expect, it } from 'vitest';
import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getSalleEffectiveMateriels,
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
