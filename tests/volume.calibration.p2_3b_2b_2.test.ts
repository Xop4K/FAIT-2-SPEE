import { describe, expect, it } from 'vitest';
import {
  canPerformExerciseInSalle,
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  getSalleEffectiveMateriels,
  isCompoundExerciseItem,
  SALLE_ALL_EQUIPMENT_NAMES,
} from '../src/data/catalog';
import {
  computeDaysMuscleVolumes,
  generateThreeProgrammes,
  getBiomechanicalOrderTier,
  getSimilarExerciseReplacements,
} from '../src/services/programGenerator';
import { assessExerciseSafety } from '../src/services/safetyFilter';
import { createDefaultUserProfile } from '../src/services/storage';
import {
  computeWeeklyVolumeTargets,
  evaluateWeeklyMuscleVolumes,
} from '../src/services/volumeTargets';
import type {
  PhysicalLimitation,
  Salle,
  UserPreferences,
  UserProfile,
} from '../src/types/workout';

const DEFAULT_PREFS: UserPreferences = {
  dureeReposDefaut: 90,
  sonFinRepos: true,
  objectifHebdo: 4,
};

const ALL_WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

const FULL_ALL_GYM: Salle = {
  id: 1,
  nom: 'Full All',
  typeSalle: 'commerciale',
  materiels: [...SALLE_ALL_EQUIPMENT_NAMES],
};

const REF_HOME_GYM: Salle = {
  id: 4,
  nom: 'Home Référence',
  typeSalle: 'home_gym',
  materiels: [
    'Poids du corps (sol)',
    'Haltères',
    'Banc inclinable / déclinable',
    'Barre droite',
    'Élastiques (résistance)',
  ],
};

const BODYWEIGHT_GYM: Salle = {
  id: 5,
  nom: 'Poids du corps uniquement',
  typeSalle: 'modulable',
  materiels: ['Poids du corps (sol)'],
};

const INDIVIDUAL_PRIORITIES = [
  'Ischio-jambiers',
  'Fessiers',
  'Biceps',
  'Triceps',
] as const;

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  const goal = overrides.objectifPrincipal ?? 'prise_masse';
  return {
    ...createDefaultUserProfile(),
    niveau: overrides.niveau ?? 'intermediaire',
    objectifs: overrides.objectifs ?? [goal],
    objectifPrincipal: goal,
    seancesParSemaine: overrides.seancesParSemaine ?? 4,
    joursDisponibles: [...ALL_WEEKDAYS],
    dureeMaxSeanceMin: overrides.dureeMaxSeanceMin ?? 60,
    sallePrefereeId: overrides.sallePrefereeId ?? FULL_ALL_GYM.id,
    limitations: overrides.limitations ?? [],
    prioritesMusculaires: overrides.prioritesMusculaires ?? [],
    ...overrides,
  };
}

function getStrictPool(gym: Salle, limitations: PhysicalLimitation[] = []) {
  const allowed = new Set(getSalleEffectiveMateriels(gym));
  return EXERCICES_CATALOG.filter(
    (ex) =>
      canPerformExerciseInSalle(ex, allowed) &&
      assessExerciseSafety(ex, limitations).verdict === 'compatible',
  );
}

describe('P2.3b-2b-2b — Priorités musculaires individuelles (Ischio-jambiers, Fessiers, Biceps, Triceps)', () => {
  it('1. Reconnaît chacune des 4 priorités séparément dans les blueprints et le scoring (objectif, 4–5j FullAll & RefHome) sans repli vers Abdos', () => {
    for (const prio of INDIVIDUAL_PRIORITIES) {
      for (const gym of [FULL_ALL_GYM, REF_HOME_GYM]) {
        const pool = getStrictPool(gym);
        for (const freq of [4, 5] as const) {
          const neutralProfile = makeProfile({
            seancesParSemaine: freq,
            sallePrefereeId: gym.id,
            prioritesMusculaires: [],
          });
          const prioProfile = makeProfile({
            seancesParSemaine: freq,
            sallePrefereeId: gym.id,
            prioritesMusculaires: [prio],
          });

          const neutralObj = generateThreeProgrammes(neutralProfile, [gym], DEFAULT_PREFS).find(
            (o) => o.strategie === 'objectif',
          )!;
          const prioObj = generateThreeProgrammes(prioProfile, [gym], DEFAULT_PREFS).find(
            (o) => o.strategie === 'objectif',
          )!;

          // La priorité individuelle est réellement prise en compte dans les blueprints (tag de séance explicite)
          const taggedDays = prioObj.days.filter((d) => d.nom.includes(`(${prio})`));
          expect(taggedDays.length).toBeGreaterThanOrEqual(2);

          // Les jours marqués ne sont pas des jours incompatibles push/pull
          for (const d of taggedDays) {
            if (prio === 'Biceps') {
              expect(d.nom.toLowerCase()).not.toContain('push');
            }
            if (prio === 'Triceps') {
              expect(d.nom.toLowerCase()).not.toContain('pull');
            }
            if (prio === 'Ischio-jambiers' || prio === 'Fessiers') {
              expect(d.nom.toLowerCase()).not.toContain('haut du corps');
            }
          }

          // Progression réelle du volume direct par rapport au profil neutre et distribution >= 2 jours
          const neutralTargets = computeWeeklyVolumeTargets(neutralProfile, pool);
          const prioTargets = computeWeeklyVolumeTargets(prioProfile, pool);
          const neutralEval = evaluateWeeklyMuscleVolumes(
            computeDaysMuscleVolumes(neutralObj.days),
            neutralTargets,
          ).find((e) => e.muscle === prio)!;
          const prioEvals = evaluateWeeklyMuscleVolumes(
            computeDaysMuscleVolumes(prioObj.days),
            prioTargets,
          );
          const prioEval = prioEvals.find((e) => e.muscle === prio)!;

          expect(prioEval.cible.prioriteRang).toBe(1);
          expect(prioEval.seriesDirectes).toBeGreaterThan(neutralEval.seriesDirectes);
          expect(prioEval.seriesDirectes).toBeGreaterThanOrEqual(prioEval.cible.cibleMin);
          expect(prioEval.seriesDirectes).toBeLessThanOrEqual(prioEval.cible.maxDirect);
          expect(prioEval.volumeEffectif).toBeLessThanOrEqual(prioEval.cible.maxEffectif);

          const activeDays = prioObj.days.filter((d) =>
            d.exercices.some((ex) => ex.musclesPrincipaux.includes(prio)),
          );
          expect(activeDays.length).toBeGreaterThanOrEqual(2);

          // Aucun créneau Abdos parasite ajouté pour une priorité autre qu'Abdominaux
          const neutralAbSlots = neutralObj.days.reduce(
            (acc, d) => acc + d.exercices.filter((ex) => ex.categorie === 'Abdominaux').length,
            0,
          );
          const prioAbSlots = prioObj.days.reduce(
            (acc, d) => acc + d.exercices.filter((ex) => ex.categorie === 'Abdominaux').length,
            0,
          );
          expect(prioAbSlots).toBeLessThanOrEqual(neutralAbSlots);

          // Respect strict des plafonds directs et effectifs sur l'ensemble du programme
          for (const ev of prioEvals) {
            expect(ev.statut).not.toBe('surcharge_directe');
            expect(ev.statut).not.toBe('surcharge_effective');
          }
        }
      }
    }
  }, 60000);

  it('2. Préserve le volume en Force haute fréquence (6j FullAll) et la stricte séparation Push/Pull (Biceps sur Pull, Triceps sur Push)', () => {
    const pool = getStrictPool(FULL_ALL_GYM);

    for (const prio of INDIVIDUAL_PRIORITIES) {
      const neutral = makeProfile({
        objectifPrincipal: 'force',
        seancesParSemaine: 6,
        sallePrefereeId: FULL_ALL_GYM.id,
        prioritesMusculaires: [],
      });
      const prioritized = makeProfile({
        objectifPrincipal: 'force',
        seancesParSemaine: 6,
        sallePrefereeId: FULL_ALL_GYM.id,
        prioritesMusculaires: [prio],
      });

      const nObj = generateThreeProgrammes(neutral, [FULL_ALL_GYM], DEFAULT_PREFS).find(
        (o) => o.strategie === 'objectif',
      )!;
      const pObj = generateThreeProgrammes(prioritized, [FULL_ALL_GYM], DEFAULT_PREFS).find(
        (o) => o.strategie === 'objectif',
      )!;

      const nEval = evaluateWeeklyMuscleVolumes(
        computeDaysMuscleVolumes(nObj.days),
        computeWeeklyVolumeTargets(neutral, pool),
      ).find((e) => e.muscle === prio)!;
      const pEvals = evaluateWeeklyMuscleVolumes(
        computeDaysMuscleVolumes(pObj.days),
        computeWeeklyVolumeTargets(prioritized, pool),
      );
      const pEval = pEvals.find((e) => e.muscle === prio)!;

      expect(pEval.seriesDirectes).toBeGreaterThan(nEval.seriesDirectes);
      expect(pEval.statut).toBe('dans_cible');

      for (const ev of pEvals) {
        expect(ev.statut).not.toBe('surcharge_directe');
        expect(ev.statut).not.toBe('surcharge_effective');
      }

      if (prio === 'Biceps') {
        for (const d of pObj.days) {
          if (d.nom.toLowerCase().includes('push')) {
            expect(d.exercices.some((ex) => ex.musclesPrincipaux.includes('Biceps'))).toBe(false);
          }
        }
      }
      if (prio === 'Triceps') {
        for (const d of pObj.days) {
          if (d.nom.toLowerCase().includes('pull')) {
            expect(d.exercices.some((ex) => ex.musclesPrincipaux.includes('Triceps'))).toBe(false);
          }
        }
      }
    }
  });

  it('3. Non-confusion biomécanique : pas de substitution Ham/Glute/Quad ni Biceps/Dos ou Triceps/Pectoraux-Épaules, et zéro hybride push-up en priorité Fessiers', () => {
    for (const gym of [FULL_ALL_GYM, REF_HOME_GYM, BODYWEIGHT_GYM]) {
      const profileGlute = makeProfile({
        seancesParSemaine: 4,
        sallePrefereeId: gym.id,
        prioritesMusculaires: ['Fessiers'],
      });
      const gluteObj = generateThreeProgrammes(profileGlute, [gym], DEFAULT_PREFS).find(
        (o) => o.strategie === 'objectif',
      )!;
      const gluteExercises = gluteObj.days.flatMap((d) =>
        d.exercices.filter((ex) => ex.musclesPrincipaux.includes('Fessiers')),
      );
      expect(gluteExercises.length).toBeGreaterThanOrEqual(2);
      for (const ex of gluteExercises) {
        expect(/\b(push[\s-]?up|plank|cobra)\b/i.test(ex.nom)).toBe(false);
      }
    }

    const hamProfile = makeProfile({
      seancesParSemaine: 4,
      sallePrefereeId: FULL_ALL_GYM.id,
      prioritesMusculaires: ['Ischio-jambiers'],
    });
    const hamObj = generateThreeProgrammes(hamProfile, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const hamTaggedDays = hamObj.days.filter((d) => d.nom.includes('(Ischio-jambiers)'));
    expect(hamTaggedDays.length).toBeGreaterThanOrEqual(2);
    for (const d of hamTaggedDays) {
      // Le premier exercice d'une séance prioritaire Ischio-jambiers cible réellement les Ischio-jambiers en principal
      expect(d.exercices[0].musclesPrincipaux).toContain('Ischio-jambiers');
    }

    const biProfile = makeProfile({
      seancesParSemaine: 4,
      sallePrefereeId: FULL_ALL_GYM.id,
      prioritesMusculaires: ['Biceps'],
    });
    const biTargets = computeWeeklyVolumeTargets(biProfile, getStrictPool(FULL_ALL_GYM));
    const biObj = generateThreeProgrammes(biProfile, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const biTaggedDays = biObj.days.filter((day) => day.nom.includes('(Biceps)'));
    expect(biTaggedDays.length).toBeGreaterThanOrEqual(2);
    for (const d of biTaggedDays) {
      const tiers = d.exercices.map((ex) => getBiomechanicalOrderTier(ex));
      for (let i = 1; i < tiers.length; i++) {
        expect(tiers[i]).toBeGreaterThanOrEqual(tiers[i - 1]);
      }
      // B4 : les polyarticulaires T0 restent avant Bras (T1) ; la séance inclut bien une isolation Biceps dédiée
      const biIso = d.exercices.filter((ex) => {
        const cat = EXERCICES_BY_ID.get(ex.exerciceId);
        return (
          ex.categorie === 'Bras' &&
          cat !== undefined &&
          !isCompoundExerciseItem(cat) &&
          ex.musclesPrincipaux.includes('Biceps') &&
          !ex.musclesPrincipaux.includes('Dos') &&
          !ex.musclesPrincipaux.includes('Triceps')
        );
      });
      expect(biIso.length).toBeGreaterThanOrEqual(1);
    }
    const biEval = evaluateWeeklyMuscleVolumes(computeDaysMuscleVolumes(biObj.days), biTargets).find(
      (e) => e.muscle === 'Biceps',
    )!;
    expect(biEval.seriesDirectes).toBeGreaterThanOrEqual(biEval.cible.cibleMin);

    const triProfile = makeProfile({
      seancesParSemaine: 4,
      sallePrefereeId: FULL_ALL_GYM.id,
      prioritesMusculaires: ['Triceps'],
    });
    const triTargets = computeWeeklyVolumeTargets(triProfile, getStrictPool(FULL_ALL_GYM));
    const triObj = generateThreeProgrammes(triProfile, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const triTaggedDays = triObj.days.filter((day) => day.nom.includes('(Triceps)'));
    expect(triTaggedDays.length).toBeGreaterThanOrEqual(2);
    let triIsolationCount = 0;
    for (const d of triTaggedDays) {
      const tiers = d.exercices.map((ex) => getBiomechanicalOrderTier(ex));
      for (let i = 1; i < tiers.length; i++) {
        expect(tiers[i]).toBeGreaterThanOrEqual(tiers[i - 1]);
      }
      // B4 : les polyarticulaires T0 restent avant Bras (T1) ; la séance inclut bien un exercice Triceps dédié sans confusion
      const triExercises = d.exercices.filter(
        (ex) =>
          ex.categorie === 'Bras' &&
          ex.musclesPrincipaux.includes('Triceps') &&
          !ex.musclesPrincipaux.includes('Pectoraux') &&
          !ex.musclesPrincipaux.includes('Épaules') &&
          !ex.musclesPrincipaux.includes('Biceps'),
      );
      expect(triExercises.length).toBeGreaterThanOrEqual(1);
      triIsolationCount += triExercises.filter((ex) => {
        const cat = EXERCICES_BY_ID.get(ex.exerciceId);
        return cat !== undefined && !isCompoundExerciseItem(cat);
      }).length;
    }
    expect(triIsolationCount).toBeGreaterThanOrEqual(1);
    const triEval = evaluateWeeklyMuscleVolumes(
      computeDaysMuscleVolumes(triObj.days),
      triTargets,
    ).find((e) => e.muscle === 'Triceps')!;
    expect(triEval.seriesDirectes).toBeGreaterThanOrEqual(triEval.cible.cibleMin);
  });

  it('4. Matériel insuffisant / limitations : conserve la cible théorique, ne choisit aucun exercice incompatible et signale la contrainte', () => {
    const cases: Array<{ prio: string; limitations: PhysicalLimitation[] }> = [
      { prio: 'Ischio-jambiers', limitations: ['genoux'] },
      { prio: 'Triceps', limitations: ['epaules'] },
    ];

    for (const { prio, limitations } of cases) {
      const profile = makeProfile({
        seancesParSemaine: 4,
        sallePrefereeId: BODYWEIGHT_GYM.id,
        limitations,
        prioritesMusculaires: [prio],
      });
      const pool = getStrictPool(BODYWEIGHT_GYM, limitations);
      const targets = computeWeeklyVolumeTargets(profile, pool);
      const options = generateThreeProgrammes(profile, [BODYWEIGHT_GYM], DEFAULT_PREFS);

      for (const opt of options) {
        const evals = evaluateWeeklyMuscleVolumes(computeDaysMuscleVolumes(opt.days), targets);
        const prioEval = evals.find((e) => e.muscle === prio)!;

        // Cible théorique conservée mais marquée non atteignable
        expect(prioEval.atteignableMateriel).toBe(false);
        expect(prioEval.cible.cibleMin).toBeGreaterThan(0);
        expect(prioEval.seriesDirectes).toBe(0);

        // Contrainte signalée explicitement (avertissement ou musclesLimites)
        const mentionsConstraint =
          (opt.musclesLimites ?? []).some((m) =>
            m.groupe.toLowerCase().includes(prio.toLowerCase()),
          ) ||
          opt.avertissements.some((w) => w.toLowerCase().includes(prio.toLowerCase()));
        expect(mentionsConstraint).toBe(true);

        // Filtrage de sécurité strict sur tous les exercices retenus
        for (const d of opt.days) {
          for (const ex of d.exercices) {
            const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
            expect(assessExerciseSafety(cat, limitations).verdict).toBe('compatible');
            expect(ex.musclesPrincipaux).not.toContain(prio);
          }
        }
      }
    }
  });

  it('5. Priorités combinées (Biceps + Triceps) et non-régression des protections P2.3b-2b-2a (Pectoraux/Épaules et plafonds des fallbacks)', () => {
    // Priorités combinées Biceps + Triceps : aucune suppression des expositions Pectoraux / Épaules / Dos
    const comboProfile = makeProfile({
      seancesParSemaine: 4,
      sallePrefereeId: FULL_ALL_GYM.id,
      prioritesMusculaires: ['Biceps', 'Triceps'],
    });
    const comboTargets = computeWeeklyVolumeTargets(comboProfile, getStrictPool(FULL_ALL_GYM));
    const comboObj = generateThreeProgrammes(comboProfile, [FULL_ALL_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const comboEvals = evaluateWeeklyMuscleVolumes(
      computeDaysMuscleVolumes(comboObj.days),
      comboTargets,
    );
    const countSlots = (opt: typeof comboObj, muscle: string) =>
      opt.days.reduce(
        (acc, d) => acc + d.exercices.filter((ex) => ex.musclesPrincipaux.includes(muscle)).length,
        0,
      );

    expect(countSlots(comboObj, 'Pectoraux')).toBeGreaterThanOrEqual(2);
    expect(countSlots(comboObj, 'Épaules')).toBeGreaterThanOrEqual(2);
    expect(countSlots(comboObj, 'Dos')).toBeGreaterThanOrEqual(2);
    expect(countSlots(comboObj, 'Biceps')).toBeGreaterThanOrEqual(2);
    expect(countSlots(comboObj, 'Triceps')).toBeGreaterThanOrEqual(2);
    for (const ev of comboEvals) {
      expect(ev.statut).not.toBe('surcharge_directe');
      expect(ev.statut).not.toBe('surcharge_effective');
    }

    // Non-régression P2.3b-2b-2a : Pectoraux <-> Épaules conservent >= 2 expositions
    for (const prio of ['Pectoraux', 'Épaules'] as const) {
      const other = prio === 'Pectoraux' ? 'Épaules' : 'Pectoraux';
      const p = makeProfile({
        seancesParSemaine: 4,
        sallePrefereeId: FULL_ALL_GYM.id,
        prioritesMusculaires: [prio],
      });
      const o = generateThreeProgrammes(p, [FULL_ALL_GYM], DEFAULT_PREFS).find(
        (x) => x.strategie === 'objectif',
      )!;
      expect(countSlots(o, other)).toBeGreaterThanOrEqual(2);
      const evals = evaluateWeeklyMuscleVolumes(
        computeDaysMuscleVolumes(o.days),
        computeWeeklyVolumeTargets(p, getStrictPool(FULL_ALL_GYM)),
      );
      expect(evals.find((e) => e.muscle === other)!.seriesDirectes).toBeGreaterThanOrEqual(
        evals.find((e) => e.muscle === other)!.cible.minDirect,
      );
    }

    // Non-régression P2.3b-2b-2a : fallbacks inter-muscles BW débutant force
    const feProfile = makeProfile({
      niveau: 'debutant',
      objectifPrincipal: 'force',
      seancesParSemaine: 4,
      sallePrefereeId: BODYWEIGHT_GYM.id,
      limitations: ['genoux'],
    });
    const feObj = generateThreeProgrammes(feProfile, [BODYWEIGHT_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'objectif',
    )!;
    const feEval = evaluateWeeklyMuscleVolumes(
      computeDaysMuscleVolumes(feObj.days),
      computeWeeklyVolumeTargets(feProfile, getStrictPool(BODYWEIGHT_GYM, ['genoux'])),
    ).find((e) => e.muscle === 'Fessiers')!;
    expect(feEval.seriesDirectes).toBeLessThanOrEqual(8);
    expect(
      feObj.avertissements.some((w) => w.includes('Dépassement de volume hebdomadaire résiduel')),
    ).toBe(false);

    const biProfile = makeProfile({
      niveau: 'debutant',
      objectifPrincipal: 'force',
      seancesParSemaine: 4,
      sallePrefereeId: BODYWEIGHT_GYM.id,
      limitations: ['bas_du_dos', 'epaules'],
    });
    const biEq = generateThreeProgrammes(biProfile, [BODYWEIGHT_GYM], DEFAULT_PREFS).find(
      (o) => o.strategie === 'equilibre',
    )!;
    const biEval = evaluateWeeklyMuscleVolumes(
      computeDaysMuscleVolumes(biEq.days),
      computeWeeklyVolumeTargets(biProfile, getStrictPool(BODYWEIGHT_GYM, ['bas_du_dos', 'epaules'])),
    ).find((e) => e.muscle === 'Biceps')!;
    expect(biEval.seriesDirectes).toBeLessThanOrEqual(7);
    expect(
      biEq.avertissements.some((w) => w.includes('Dépassement de volume hebdomadaire résiduel')),
    ).toBe(false);
  });

  it('6. Filtre étirements/postures : exclut 11587 et 11582 des candidats de renforcement, conserve 10332 et préserve les filtres existants', () => {
    // 1 & 2. IDs 11587 (Seated Wide Angle Pose Sequence) et 11582 (Reclining Big Toe Pose With Rope)
    // ne sont plus retenus comme candidats de renforcement (via le filtre interne isStrengthCandidate)
    const hamAnchor = 10795; // Standing Single Leg Curl (Ischio-jambiers principal)
    const hamReplacementsFull = getSimilarExerciseReplacements(
      hamAnchor,
      { salle: FULL_ALL_GYM },
      1000,
    );
    const hamReplacementIdsFull = new Set(hamReplacementsFull.map((ex) => ex.id));
    expect(hamReplacementIdsFull.has(11587)).toBe(false);
    expect(hamReplacementIdsFull.has(11582)).toBe(false);
    // Vérifie que de vrais exercices ischio-jambiers restent bien présents
    expect(hamReplacementIdsFull.has(13193)).toBe(true); // Glute-Ham Raise

    // Vérification directe en contexte poids du corps avec priorité Ischio-jambiers
    const bwHamProfile = makeProfile({
      seancesParSemaine: 4,
      sallePrefereeId: BODYWEIGHT_GYM.id,
      prioritesMusculaires: ['Ischio-jambiers'],
    });
    const bwHamOptions = generateThreeProgrammes(bwHamProfile, [BODYWEIGHT_GYM], DEFAULT_PREFS);
    for (const opt of bwHamOptions) {
      const pickedIds = opt.days.flatMap((d) => d.exercices.map((ex) => ex.exerciceId));
      expect(pickedIds).not.toContain(11587);
      expect(pickedIds).not.toContain(11582);
    }

    // 3. Un véritable exercice de renforcement comme Dumbbell Iron Cross (ID 10332) reste sélectionnable
    expect(EXERCICES_BY_ID.get(10332)?.nom).toBe('Dumbbell Iron Cross');
    const shoulderAnchor = EXERCICES_CATALOG.find(
      (ex) =>
        ex.id !== 10332 &&
        ex.categorie === 'Épaules' &&
        ex.muscles.some((m) => m.muscle === 'Épaules' && m.role === 'principal'),
    )!;
    const shoulderReplacements = getSimilarExerciseReplacements(
      shoulderAnchor.id,
      { salle: FULL_ALL_GYM },
      1000,
    );
    expect(shoulderReplacements.some((ex) => ex.id === 10332)).toBe(true);

    // 4. Les filtres existants d'étirement et de récupération continuent de fonctionner
    const existingExcludedIds = [
      11511, // Hamstring Stretch
      11576, // Leg Up Hamstring Stretch
      11585, // Runners Stretch
      11604, // World Greatest Stretch
      10016, // Assisted Prone Hamstring
      11708, // Assisted Lying Calves Stretch
      11709, // Assisted Lying Glutes Stretch
      11512, // All Fours Squad Stretch
    ];
    for (const excludedId of existingExcludedIds) {
      expect(EXERCICES_BY_ID.has(excludedId)).toBe(true);
      expect(hamReplacementIdsFull.has(excludedId)).toBe(false);
    }

    const recoveryIds = [
      11368, // Ankle Circles
      13214, // Arms Apart Circular Toe Touch (Male)
      10010, // Assisted Hanging Knee Raise With Throw Down
      10012, // Assisted Lying Leg Raise With Lateral Throw Down
      10013, // Assisted Lying Leg Raise With Throw Down
    ];
    for (const excludedId of recoveryIds) {
      const target = EXERCICES_BY_ID.get(excludedId);
      expect(target).toBeDefined();
      const sameCatAnchor = EXERCICES_CATALOG.find(
        (ex) =>
          ex.id !== excludedId &&
          ex.categorie === target!.categorie &&
          ex.muscles.some((m) => m.role === 'principal'),
      )!;
      const replacements = getSimilarExerciseReplacements(
        sameCatAnchor.id,
        { salle: FULL_ALL_GYM },
        1000,
      );
      expect(replacements.some((ex) => ex.id === excludedId)).toBe(false);
    }
  });
});
