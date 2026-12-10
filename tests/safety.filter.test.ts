import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  EXERCICES_BY_ID,
  EXERCICES_CATALOG,
  isNonStandardCatalogExercise,
} from '../src/data/catalog';
import {
  applyAdaptationProposal,
  generateAdaptationProposals,
} from '../src/services/adaptationEngine';
import {
  generateThreeProgrammes,
  getSimilarExerciseReplacements,
  getSimilarExerciseReplacementsWithSafety,
} from '../src/services/programGenerator';
import {
  assessExerciseSafety,
  isExerciseCompatibleForAutoGeneration,
  NON_MEDICAL_SAFETY_DISCLAIMER,
  type SafetyVerdict,
} from '../src/services/safetyFilter';
import {
  applyGeneratedProgrammeOption,
  createDefaultUserProfile,
  createInitialDatabase,
} from '../src/services/storage';
import type {
  ExerciceCatalogItem,
  PhysicalLimitation,
  Salle,
  UserPreferences,
} from '../src/types/workout';

const DEFAULT_PREFS: UserPreferences = {
  dureeReposDefaut: 90,
  sonFinRepos: true,
  objectifHebdo: 3,
};

const VALID_VERDICTS = new Set<SafetyVerdict>(['compatible', 'prudence', 'incompatible']);

function findCatalogByName(pattern: RegExp) {
  const found = EXERCICES_CATALOG.find((e) => pattern.test(e.nom));
  if (!found) throw new Error(`Exercice introuvable pour le motif ${pattern}`);
  return found;
}

describe('Étape 2 — Sécurité des limitations physiques (safetyFilter)', () => {
  it('couvre l’intégralité des 1 324 exercices du catalogue pour chaque limitation sans erreur', () => {
    expect(EXERCICES_CATALOG.length).toBe(1324);

    const limitations: PhysicalLimitation[] = [
      'genoux',
      'bas_du_dos',
      'epaules',
      'poignets_coudes',
      'cervicales',
    ];

    for (const lim of limitations) {
      let compatCount = 0;
      let prudenceCount = 0;
      let incompatCount = 0;

      for (const ex of EXERCICES_CATALOG) {
        const report = assessExerciseSafety(ex, [lim]);
        expect(VALID_VERDICTS.has(report.verdict)).toBe(true);
        if (report.verdict === 'compatible') {
          compatCount++;
          expect(report.requiresExplicitValidation).toBe(false);
        } else if (report.verdict === 'prudence') {
          prudenceCount++;
          expect(report.requiresExplicitValidation).toBe(true);
          expect(report.reasons.length).toBeGreaterThan(0);
          expect(report.cautionAdvices.length).toBeGreaterThan(0);
        } else {
          incompatCount++;
          expect(report.blockedBy).toContain(lim);
          expect(report.reasons.length).toBeGreaterThan(0);
        }
      }

      expect(compatCount).toBeGreaterThan(0);
      expect(prudenceCount).toBeGreaterThan(0);
      expect(incompatCount).toBeGreaterThan(0);
      expect(compatCount + prudenceCount + incompatCount).toBe(1324);
    }
  });

  it('classe avec prudence les exercices sensibles des genoux, bas du dos et épaules', () => {
    // Genoux
    const fullSquat = findCatalogByName(/^Barbell Full Squat$/i);
    const jumpSquat = findCatalogByName(/Jump Squat/i);
    const legExtension = findCatalogByName(/Lever Leg Extension/i);
    const seatedCurl = findCatalogByName(/^Dumbbell Seated Bicep Curl$/i);

    expect(assessExerciseSafety(fullSquat, ['genoux']).verdict).toBe('incompatible');
    expect(assessExerciseSafety(jumpSquat, ['genoux']).verdict).toBe('incompatible');
    expect(assessExerciseSafety(legExtension, ['genoux']).verdict).toBe('incompatible');
    expect(assessExerciseSafety(seatedCurl, ['genoux']).verdict).toBe('compatible');

    // Bas du dos
    const deadlift = findCatalogByName(/^Barbell Deadlift$/i);
    const goodMorning = findCatalogByName(/Good Morning/i);
    const bentRow = findCatalogByName(/^Barbell Bent Over Row$/i);

    expect(assessExerciseSafety(deadlift, ['bas_du_dos']).verdict).toBe('incompatible');
    expect(assessExerciseSafety(goodMorning, ['bas_du_dos']).verdict).toBe('incompatible');
    // Détecté via les instructions/mouvement ("Penche-toi vers l'avant"), même sans tag Lombaires explicite
    expect(assessExerciseSafety(bentRow, ['bas_du_dos']).verdict).toBe('incompatible');

    // Épaules
    const behindHeadPress = findCatalogByName(/Behind Head Military Press/i);
    const overheadPressBar = findCatalogByName(/^Barbell Seated Overhead Press$/i);
    const benchPress = findCatalogByName(/^Barbell Bench Press$/i);

    expect(assessExerciseSafety(behindHeadPress, ['epaules']).verdict).toBe('incompatible');
    expect(assessExerciseSafety(overheadPressBar, ['epaules']).verdict).toBe('incompatible');
    // Pectoraux sollicitant Épaules en secondaire -> Prudence (validation requise)
    expect(assessExerciseSafety(benchPress, ['epaules']).verdict).toBe('prudence');

    // Cervicales & Poignets/Coudes
    const neckStretch = findCatalogByName(/Neck Side Stretch/i);
    const wristCurl = findCatalogByName(/Barbell Wrist Curl/i);
    expect(assessExerciseSafety(neckStretch, ['cervicales']).verdict).toBe('incompatible');
    expect(assessExerciseSafety(wristCurl, ['poignets_coudes']).verdict).toBe('incompatible');
  });

  it('gère les limitations multiples simultanées en retenant toujours le verdict le plus strict', () => {
    const multiLims: PhysicalLimitation[] = ['genoux', 'bas_du_dos', 'epaules'];

    for (const ex of EXERCICES_CATALOG) {
      const combined = assessExerciseSafety(ex, multiLims);
      const individualVerdicts = multiLims.map((l) => assessExerciseSafety(ex, [l]).verdict);

      if (individualVerdicts.includes('incompatible')) {
        expect(combined.verdict).toBe('incompatible');
      } else if (individualVerdicts.includes('prudence')) {
        expect(combined.verdict).toBe('prudence');
      } else {
        expect(combined.verdict).toBe('compatible');
      }
    }

    const deadlift = findCatalogByName(/^Barbell Deadlift$/i);
    const report = assessExerciseSafety(deadlift, ['genoux', 'bas_du_dos', 'epaules']);
    expect(report.verdict).toBe('incompatible');
    expect(report.blockedBy).toContain('bas_du_dos');
  });

  it('ne contourne jamais les limitations lors de la génération automatique et signale les groupes non couverts', () => {
    const restrictedGym: Salle = {
      id: 99,
      nom: 'Studio Minimal',
      materiels: ['Poids du corps (sol)', 'Haltères'],
    };

    const profile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire' as const,
      seancesParSemaine: 3,
      limitations: ['genoux', 'bas_du_dos', 'epaules'] as PhysicalLimitation[],
      sallePrefereeId: 99,
      questionnaireComplete: true,
    };

    const options = generateThreeProgrammes(profile, [restrictedGym], DEFAULT_PREFS);
    expect(options).toHaveLength(3);

    for (const opt of options) {
      expect(opt.mentionNonMedicale).toBe(NON_MEDICAL_SAFETY_DISCLAIMER);
      // Aucun exercice généré automatiquement ne doit être incompatible ni Prudence non validé
      for (const day of opt.days) {
        for (const planned of day.exercices) {
          const cat = EXERCICES_BY_ID.get(planned.exerciceId);
          expect(cat).toBeDefined();
          expect(
            isExerciseCompatibleForAutoGeneration(cat!, profile.limitations),
          ).toBe(true);
          expect(assessExerciseSafety(cat!, profile.limitations).verdict).toBe('compatible');
        }
      }

      // Avec la limitation Épaules, aucun exercice direct d'épaules n'est "compatible" sans validation :
      // le moteur doit le signaler au lieu d'inventer un exercice non lié ou de contourner la sécurité
      expect(opt.musclesLimites && opt.musclesLimites.length > 0).toBe(true);
      expect(opt.avertissements.length).toBeGreaterThan(0);
    }
  });

  it('autorise un exercice "Prudence" en génération uniquement s’il est explicitement validé', () => {
    const benchPress = findCatalogByName(/^Barbell Bench Press$/i);
    expect(assessExerciseSafety(benchPress, ['epaules']).verdict).toBe('prudence');

    expect(isExerciseCompatibleForAutoGeneration(benchPress, ['epaules'])).toBe(false);
    expect(
      isExerciseCompatibleForAutoGeneration(benchPress, ['epaules'], new Set([benchPress.id])),
    ).toBe(true);

    // Jamais autorisé s'il est incompatible, même si son ID figurait dans validatedCautionIds
    const behindHeadPress = findCatalogByName(/Behind Head Military Press/i);
    expect(
      isExerciseCompatibleForAutoGeneration(
        behindHeadPress,
        ['epaules'],
        new Set([behindHeadPress.id]),
      ),
    ).toBe(false);
  });

  it('filtre strictement les exercices incompatibles lors des remplacements similaires', () => {
    const fullSquat = findCatalogByName(/^Barbell Full Squat$/i);
    const autoReplacements = getSimilarExerciseReplacements(
      fullSquat.id,
      { limitations: ['genoux', 'bas_du_dos'] },
      12,
    );

    for (const rep of autoReplacements) {
      expect(assessExerciseSafety(rep, ['genoux', 'bas_du_dos']).verdict).toBe('compatible');
    }

    const withSafety = getSimilarExerciseReplacementsWithSafety(
      fullSquat.id,
      { limitations: ['genoux', 'bas_du_dos'] },
      12,
    );
    for (const rep of withSafety.compatible) {
      expect(assessExerciseSafety(rep, ['genoux', 'bas_du_dos']).verdict).toBe('compatible');
    }
    for (const item of withSafety.caution) {
      expect(item.report.verdict).toBe('prudence');
    }
  });

  it('garantit que le message de sécurité ne présente jamais le filtre comme médicalement validé', () => {
    const lower = NON_MEDICAL_SAFETY_DISCLAIMER.toLowerCase();
    expect(lower).toContain('indicative');
    expect(lower).toMatch(/ni un diagnostic médical|non.*médical/);
    expect(lower).toContain('professionnel de santé');
  });
});

describe('Lot 3 — Renforcement ciblé du filtre de sécurité', () => {
  it('classe avec raison explicite tous les exercices signalés par l’audit', () => {
    const cases: Array<{
      pattern: RegExp;
      expected: Array<{ lim: PhysicalLimitation; verdict: SafetyVerdict }>;
    }> = [
      {
        pattern: /^Back Lever$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'incompatible' },
          { lim: 'bas_du_dos', verdict: 'prudence' },
          { lim: 'cervicales', verdict: 'prudence' },
        ],
      },
      {
        pattern: /^Front Lever$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'prudence' },
          { lim: 'bas_du_dos', verdict: 'prudence' },
          { lim: 'cervicales', verdict: 'prudence' },
        ],
      },
      {
        pattern: /^Full Planche$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'incompatible' },
          { lim: 'bas_du_dos', verdict: 'prudence' },
          { lim: 'cervicales', verdict: 'prudence' },
        ],
      },
      {
        pattern: /^Lean Planche$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'incompatible' },
        ],
      },
      {
        pattern: /^Muscle Up$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'incompatible' },
          { lim: 'bas_du_dos', verdict: 'prudence' },
        ],
      },
      {
        pattern: /^Muscle-Up \(On Vertical Bar\)$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'incompatible' },
        ],
      },
      {
        pattern: /^Kipping Muscle Up$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'incompatible' },
          { lim: 'bas_du_dos', verdict: 'incompatible' },
        ],
      },
      {
        pattern: /^Weighted One Hand Pull Up$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'incompatible' },
          { lim: 'bas_du_dos', verdict: 'prudence' },
        ],
      },
      {
        pattern: /^One Arm Chin-Up$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'incompatible' },
        ],
      },
      {
        pattern: /^Shoulder Tap Push-Up$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'incompatible' },
          { lim: 'bas_du_dos', verdict: 'prudence' },
        ],
      },
      {
        pattern: /^Barbell Guillotine Bench Press$/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'cervicales', verdict: 'incompatible' },
          { lim: 'poignets_coudes', verdict: 'prudence' },
        ],
      },
      {
        pattern: /Behind Head Military Press/i,
        expected: [
          { lim: 'epaules', verdict: 'incompatible' },
          { lim: 'cervicales', verdict: 'incompatible' },
        ],
      },
    ];

    for (const c of cases) {
      const ex = findCatalogByName(c.pattern);
      expect(isNonStandardCatalogExercise(ex)).toBe(true);
      for (const exp of c.expected) {
        const report = assessExerciseSafety(ex, [exp.lim]);
        expect(report.verdict).toBe(exp.verdict);
        expect(report.reasons.length).toBeGreaterThan(0);
        expect(report.summaryReason.length).toBeGreaterThan(10);
      }
    }
  });

  it('protège les exercices aux métadonnées incomplètes ou minimales sans faux sentiment de compatibilité', () => {
    const incompleteBackLever: ExerciceCatalogItem = {
      id: 999001,
      nom: 'Back Lever',
      materiel: 'Poids du corps',
      categorie: 'Dos',
      illustration: '',
      muscles: [{ muscle: 'Dos', role: 'principal' }],
      instructionsFr: [],
    };
    const incompleteShoulderTap: ExerciceCatalogItem = {
      id: 999002,
      nom: 'Shoulder Tap Push-Up',
      materiel: 'Poids du corps',
      categorie: 'Pectoraux',
      illustration: '',
      muscles: [{ muscle: 'Pectoraux', role: 'principal' }],
      instructionsFr: ['Place tes mains au niveau de la poitrine.'],
    };
    const incompleteFloorPushUp: ExerciceCatalogItem = {
      id: 999003,
      nom: 'Standard Push-Up',
      materiel: 'Poids du corps',
      categorie: 'Pectoraux',
      illustration: '',
      muscles: [{ muscle: 'Pectoraux', role: 'principal' }],
      instructionsFr: [],
    };

    expect(assessExerciseSafety(incompleteBackLever, ['epaules']).verdict).toBe('incompatible');
    expect(assessExerciseSafety(incompleteBackLever, ['poignets_coudes']).verdict).toBe(
      'incompatible',
    );
    expect(assessExerciseSafety(incompleteShoulderTap, ['epaules']).verdict).toBe('incompatible');
    expect(assessExerciseSafety(incompleteShoulderTap, ['poignets_coudes']).verdict).toBe(
      'incompatible',
    );
    expect(assessExerciseSafety(incompleteFloorPushUp, ['epaules']).verdict).toBe('prudence');
    expect(assessExerciseSafety(incompleteFloorPushUp, ['poignets_coudes']).verdict).toBe(
      'prudence',
    );
  });

  it('évite les faux positifs sur les exercices standards, unilatéraux aux haltères, câbles et corde haut du corps', () => {
    // Rowing unilatéral aux haltères : ne doit PAS être bloqué par la règle One Arm Pull-Up
    const dbOneArmRow = findCatalogByName(/^Dumbbell One Arm Bent-Over Row$/i);
    expect(assessExerciseSafety(dbOneArmRow, ['epaules']).verdict).toBe('compatible');
    expect(assessExerciseSafety(dbOneArmRow, ['cervicales']).verdict).toBe('compatible');
    expect(isNonStandardCatalogExercise(dbOneArmRow)).toBe(false);

    // Extension triceps à la poulie haute corde (mentionne "derrière ta tête" dans les instructions)
    const cableOverheadTriceps = findCatalogByName(
      /^Cable Overhead Triceps Extension \(Rope Attachment\)$/i,
    );
    expect(assessExerciseSafety(cableOverheadTriceps, ['cervicales']).verdict).toBe('compatible');
    expect(assessExerciseSafety(cableOverheadTriceps, ['epaules']).verdict).toBe('prudence');

    // Kickback triceps assis buste penché : prudence lombaire, pas incompatible
    const seatedKickback = findCatalogByName(/^Dumbbell Seated Bent Over Alternate Kickback$/i);
    expect(assessExerciseSafety(seatedKickback, ['bas_du_dos']).verdict).toBe('prudence');

    // Crunch avec mains derrière la tête : cervicales incompatible, mais Épaules doit rester compatible
    const tuckCrunch = findCatalogByName(/^Tuck Crunch$/i);
    expect(assessExerciseSafety(tuckCrunch, ['epaules']).verdict).toBe('compatible');
    expect(assessExerciseSafety(tuckCrunch, ['cervicales']).verdict).toBe('incompatible');

    // Grimper de corde (Dos) : ne doit PAS être bloqué sur Genoux comme la corde à sauter
    const ropeClimb = findCatalogByName(/^Rope Climb$/i);
    expect(assessExerciseSafety(ropeClimb, ['genoux']).verdict).toBe('compatible');

    // Standing Archer (étirement debout) : ne doit pas être confondu avec Archer Pull-Up
    const standingArcher = findCatalogByName(/^Standing Archer$/i);
    expect(isNonStandardCatalogExercise(standingArcher)).toBe(false);
    expect(assessExerciseSafety(standingArcher, ['epaules']).verdict).toBe('prudence');

    // Exercices classiques de référence préservés
    const benchPress = findCatalogByName(/^Barbell Bench Press$/i);
    const seatedRow = findCatalogByName(/^Cable Seated Row$/i);
    const latPulldown = findCatalogByName(/^Cable Lat Pulldown Full Range Of Motion$/i);
    expect(assessExerciseSafety(benchPress, ['epaules']).verdict).toBe('prudence');
    expect(assessExerciseSafety(benchPress, ['cervicales']).verdict).toBe('compatible');
    expect(assessExerciseSafety(seatedRow, ['epaules']).verdict).toBe('compatible');
    expect(assessExerciseSafety(latPulldown, ['cervicales']).verdict).toBe('compatible');
  });

  it('maintient une cohérence stricte entre génération (3 stratégies), remplacements similaires et adaptation', () => {
    const baseDb = createInitialDatabase();
    const profile = {
      ...createDefaultUserProfile(),
      niveau: 'intermediaire' as const,
      seancesParSemaine: 4,
      limitations: ['epaules', 'poignets_coudes'] as PhysicalLimitation[],
      sallePrefereeId: 1,
      questionnaireComplete: true,
    };

    const fullGym: Salle = {
      id: 1,
      nom: 'Salle complète',
      materiels: [
        'Poids du corps (sol)',
        'Haltères',
        'Barre droite',
        'Barre EZ',
        'Poulie haute',
        'Poulie basse',
        'Poulie réglable (colonne)',
        'Vis-à-vis (double poulie)',
        'Corde (poulie)',
        'Banc plat',
        'Banc inclinable / déclinable',
        'Rack à squat / Cage',
        'Barre de traction',
        'Barres parallèles / Dips',
        'Presse à cuisses / Hack squat',
        'Machine Leg Extension',
        'Machine Leg Curl',
        'Machine Pectoraux (Chest / Pec Deck)',
        'Machine Dos (Tirage / Rowing)',
        'Machine Épaules (Press / Élévations)',
        'Machine Bras (Biceps / Triceps)',
        'Machine Tractions / Dips assistés',
      ],
    };

    const options = generateThreeProgrammes(profile, [fullGym], baseDb.preferences);
    expect(options).toHaveLength(3);

    const forbiddenNames = [
      'Back Lever',
      'Front Lever',
      'Full Planche',
      'Muscle Up',
      'Kipping Muscle Up',
      'One Arm Chin-Up',
      'Shoulder Tap Push-Up',
      'Barbell Guillotine Bench Press',
    ];

    for (const opt of options) {
      for (const day of opt.days) {
        for (const ex of day.exercices) {
          const cat = EXERCICES_BY_ID.get(ex.exerciceId)!;
          expect(forbiddenNames).not.toContain(cat.nom);
          expect(assessExerciseSafety(cat, profile.limitations).verdict).toBe('compatible');
        }
      }
    }

    // Remplacements similaires (SimilarExerciseModal / ProgrammeView)
    const muscleUp = findCatalogByName(/^Muscle Up$/i);
    const repCheck = getSimilarExerciseReplacementsWithSafety(
      muscleUp.id,
      { salle: fullGym, limitations: profile.limitations },
      10,
    );
    for (const c of repCheck.compatible) {
      expect(assessExerciseSafety(c, profile.limitations).verdict).toBe('compatible');
    }
    for (const item of repCheck.caution) {
      expect(item.report.verdict).toBe('prudence');
    }

    // Injection d'un exercice signalé dans un programme actif :
    // generateAdaptationProposals et applyAdaptationProposal doivent proposer et appliquer uniquement une alternative compatible
    const chosen = options[0];
    const appliedDb = applyGeneratedProgrammeOption(
      { ...baseDb, profile, salles: [fullGym] },
      chosen.days,
      {
        strategie: chosen.strategie,
        salleId: chosen.salleId,
        rationale: chosen.rationale,
        reposSec: chosen.reposSec,
        replaceActiveProgrammes: true,
      },
    );
    const prog = appliedDb.programmes[0];
    expect(prog).toBeDefined();
    const injectedDb = {
      ...appliedDb,
      programmes: appliedDb.programmes.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              exercices: [
                ...p.exercices,
                {
                  exerciceId: muscleUp.id,
                  ordre: p.exercices.length + 1,
                  nombreSeries: 3,
                  repetitionsMin: 6,
                  repetitionsMax: 10,
                },
              ],
            }
          : p,
      ),
    };

    const proposals = generateAdaptationProposals(injectedDb);
    const replaceProp = proposals.find(
      (p) => p.type === 'replace_exercise' && p.exerciceId === muscleUp.id,
    );
    expect(replaceProp).toBeDefined();
    expect(replaceProp!.remplacementExerciceId).toBeDefined();

    const repCat = EXERCICES_BY_ID.get(replaceProp!.remplacementExerciceId!);
    expect(repCat).toBeDefined();
    expect(assessExerciseSafety(repCat!, profile.limitations).verdict).toBe('compatible');

    const dbWithPending = { ...injectedDb, adaptationProposals: proposals };
    const afterApply = applyAdaptationProposal(dbWithPending, replaceProp!.id);
    const updatedProg = afterApply.programmes.find((p) => p.id === prog.id)!;
    expect(updatedProg.exercices.some((e) => e.exerciceId === muscleUp.id)).toBe(false);
    expect(
      updatedProg.exercices.some((e) => e.exerciceId === replaceProp!.remplacementExerciceId),
    ).toBe(true);
  });

  it('préserve l’intégralité des 1 324 exercices et identifiants uniques du catalogue', () => {
    expect(EXERCICES_CATALOG).toHaveLength(1324);
    const ids = new Set(EXERCICES_CATALOG.map((e) => e.id));
    expect(ids.size).toBe(1324);
  });
});

