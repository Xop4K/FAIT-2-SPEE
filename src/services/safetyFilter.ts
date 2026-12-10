import type {
  ExerciceCatalogItem,
  PhysicalLimitation,
  UserProfile,
} from '../types/workout';

export type SafetyVerdict = 'compatible' | 'prudence' | 'incompatible';

export interface ExerciseLimitationAssessment {
  limitation: PhysicalLimitation;
  limitationLabel: string;
  verdict: SafetyVerdict;
  reasons: string[];
  cautionAdvice?: string;
}

export interface ExerciseSafetyReport {
  exerciseId: number;
  verdict: SafetyVerdict;
  assessments: ExerciseLimitationAssessment[];
  blockedBy: PhysicalLimitation[];
  cautionFor: PhysicalLimitation[];
  reasons: string[];
  cautionAdvices: string[];
  summaryReason: string;
  requiresExplicitValidation: boolean;
}

export const NON_MEDICAL_SAFETY_DISCLAIMER =
  'Information sportive indicative uniquement : ces programmes et filtres s’appuient sur les métadonnées du catalogue et ne constituent ni un diagnostic médical, ni une prescription, ni une garantie d’absence de risque. En cas de douleur, blessure ou pathologie, consulte un professionnel de santé ou un kinésithérapeute.';

export const LIMITATION_LABELS: Record<PhysicalLimitation, string> = {
  epaules: 'Épaules',
  bas_du_dos: 'Bas du dos (lombaires)',
  genoux: 'Genoux',
  poignets_coudes: 'Poignets / coudes',
  cervicales: 'Cervicales / nuque',
};

const VERDICT_RANK: Record<SafetyVerdict, number> = {
  compatible: 0,
  prudence: 1,
  incompatible: 2,
};

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function worstVerdict(a: SafetyVerdict, b: SafetyVerdict): SafetyVerdict {
  return VERDICT_RANK[a] >= VERDICT_RANK[b] ? a : b;
}

function getMuscleRoles(ex: ExerciceCatalogItem): {
  primary: Set<string>;
  secondary: Set<string>;
  all: Set<string>;
} {
  const primary = new Set<string>();
  const secondary = new Set<string>();
  const all = new Set<string>();

  for (const m of ex.muscles) {
    all.add(m.muscle);
    if (m.role === 'principal') primary.add(m.muscle);
    else secondary.add(m.muscle);
  }
  return { primary, secondary, all };
}

function isFreeAxialOrHeavyEquipment(materiel: string): boolean {
  return (
    materiel === 'Barre' ||
    materiel === 'Barre olympique' ||
    materiel === 'Trap bar' ||
    materiel === 'Kettlebell' ||
    materiel === 'Lesté' ||
    materiel === 'Masse' ||
    materiel === 'Pneu'
  );
}

function isGuidedOrControlledEquipment(materiel: string): boolean {
  return (
    materiel === 'Machine guidée' ||
    materiel === 'Machine assistée' ||
    materiel === 'Poulie' ||
    materiel === 'Élastique'
  );
}

function isBallisticOrHighImpact(nameNorm: string, instrNorm: string, materiel: string): boolean {
  if (materiel === 'Masse' || materiel === 'Pneu' || materiel === 'Corde') {
    if (/corde.*sauter|battle|ondulatoire|slam|frappe|masse|pneu/.test(`${nameNorm} ${instrNorm}`)) {
      return true;
    }
  }
  return /\b(jump|saut|saute|sautee|plyo|burpee|box jump|snatch|clean and jerk|clean & jerk|thruster|explosif|explosive|clap|bond)\b/.test(
    `${nameNorm} ${instrNorm}`,
  );
}

function evaluateShoulderLimitation(
  ex: ExerciceCatalogItem,
  muscles: ReturnType<typeof getMuscleRoles>,
  nameNorm: string,
  instrNorm: string,
): ExerciseLimitationAssessment {
  const combined = `${nameNorm} ${instrNorm}`;
  const eq = ex.materiel;
  const reasons: string[] = [];
  const state: { verdict: SafetyVerdict } = { verdict: 'compatible' };

  const escalate = (next: SafetyVerdict, reason: string) => {
    state.verdict = worstVerdict(state.verdict, next);
    if (!reasons.includes(reason)) reasons.push(reason);
  };

  // High-impingement / behind-the-neck / guillotine / upright row / unsupported dips / overhead ballistic
  const isSupineExtensionOrPullover = /\b(tricep|triceps|pullover)\b/.test(nameNorm);
  const isUpperShoulderBearingCategory =
    ex.categorie === 'Épaules' ||
    ex.categorie === 'Dos' ||
    ex.categorie === 'Pectoraux' ||
    muscles.primary.has('Épaules');

  if (
    (/\b(behind neck|behind head)\b/.test(nameNorm) && !isSupineExtensionOrPullover) ||
    (isUpperShoulderBearingCategory &&
      /\b(behind neck|behind head|derriere la tete|derriere ta tete|derriere la nuque|nuque)\b/.test(
        combined,
      ))
  ) {
    escalate(
      'incompatible',
      'Mouvement derrière la tête ou vers la nuque sur chaîne scapulo-humérale (forte contrainte capsulaire et sous-acromiale).',
    );
  }

  if (/\bguillotine\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Développé guillotine : descente vers la nuque en forte abduction d’épaule et contrainte capsulaire antérieure majeure.',
    );
  }

  // Straight-arm gymnastics levers, Maltese/Planche, Muscle-Up, dynamic single-arm calisthenics
  if (/\b(back lever|front lever|skin the cat)\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Figure de levier ou rotation extrême en suspension bras tendus imposant un couple majeur sur l’épaule et la coiffe.',
    );
  }

  if (/\b(full |straddle |lean |frog )?(planche|maltese)\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Planche / Maltese : cisaillement antérieur extrême sur l’épaule en protraction maximale bras tendus.',
    );
  }

  if (/\bmuscle[- ]?up\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Muscle-Up : transition explosive tirage-poussée en rotation interne brutale et forte charge sur l’épaule.',
    );
  }

  if (
    (eq === 'Poids du corps' || eq === 'Lesté') &&
    /\b((one|single) (arm|hand) (pull[- ]?up|chin[- ]?up|push[- ]?up|dip)|archer (pull[- ]?up|push[- ]?up))\b/.test(
      nameNorm,
    )
  ) {
    escalate(
      'incompatible',
      'Mouvement calisthénique unilatéral au poids du corps concentrant la charge sur une seule épaule.',
    );
  }

  if (/\b(shoulder tap|chest tap)\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Appui dynamique alterné sur un seul bras créant une surcharge instable sur l’épaule porteuse.',
    );
  }

  if (/\b(upright row|tirage menton)\b/.test(combined)) {
    escalate(
      'incompatible',
      'Tirage vertical en rotation interne (risque d’accrochage sous-acromial sur épaule sensible).',
    );
  }

  if (/\barnold\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Développé Arnold impliquant une rotation combinée sous charge au-dessus de l’épaule.',
    );
  }

  if (/\b(dip|dips)\b/.test(nameNorm) && !isGuidedOrControlledEquipment(eq)) {
    escalate(
      'incompatible',
      'Dips non assistés sollicitant fortement l’avant de l’épaule en extension profonde.',
    );
  }

  if (
    /\b(handstand|poirier|overhead squat|snatch|clean and jerk|clean & jerk|thruster|windmill|turkish get)\b/.test(
      nameNorm,
    ) ||
    (ex.categorie === 'Pectoraux' &&
      /\b(plyo|clap|drop push|superman push|depth jump)\b/.test(nameNorm)) ||
    (isBallisticOrHighImpact(nameNorm, instrNorm, eq) &&
      (ex.categorie === 'Épaules' || muscles.all.has('Épaules')))
  ) {
    escalate(
      'incompatible',
      'Mouvement explosif ou de stabilisation lourde sollicitant fortement l’épaule.',
    );
  }

  // Heavy overhead press with barbell/kettlebell/weighted
  if (
    /\b(overhead press|military press|developpe militaire|shoulder press|push press|jerk)\b/.test(
      combined,
    ) &&
    isFreeAxialOrHeavyEquipment(eq)
  ) {
    escalate(
      'incompatible',
      `Poussée verticale au-dessus de la tête avec matériel libre lourd (${eq}).`,
    );
  }

  // Direct shoulder category or primary deltoid work
  if (ex.categorie === 'Épaules' || muscles.primary.has('Épaules')) {
    if (
      isFreeAxialOrHeavyEquipment(eq) &&
      /\b(raise|elevation|press|developpe|pull|skier|fly)\b/.test(nameNorm)
    ) {
      escalate(
        'incompatible',
        `Travail direct des épaules (muscle principal) avec bras de levier et charge libre (${eq}).`,
      );
    } else {
      escalate(
        'prudence',
        'Sollicite directement les épaules en muscle principal (amplitude et charge à contrôler).',
      );
    }
  } else if (muscles.secondary.has('Épaules')) {
    if (/\b(pullover|wide-grip|prise large|fly|ecarte|pec deck)\b/.test(combined)) {
      escalate(
        'prudence',
        'Forte ouverture ou étirement scapulo-huméral avec implication secondaire des épaules.',
      );
    } else {
      escalate(
        'prudence',
        'Implique les épaules comme muscle secondaire (mouvement de poussée ou de tirage du haut du corps).',
      );
    }
  } else if (/\b(push[- ]?up|pompe)\b/.test(nameNorm)) {
    escalate(
      'prudence',
      'Mouvement de pompe sollicitant l’avant de l’épaule en appui (amplitude et placement scapulaire à contrôler).',
    );
  } else if (
    /\b(au-dessus de la tete|sur tes epaules|sur les epaules|sur tes deltoides|bras tendus)\b/.test(
      instrNorm,
    )
  ) {
    escalate(
      'prudence',
      'Les instructions mentionnent un placement de charge sur les épaules ou bras levés au-dessus de la tête.',
    );
  }

  return {
    limitation: 'epaules',
    limitationLabel: LIMITATION_LABELS.epaules,
    verdict: state.verdict,
    reasons,
    ...(state.verdict === 'prudence'
      ? {
          cautionAdvice:
            'Privilégie une amplitude sans douleur, garde les omoplates stables et évite les charges lourdes au-dessus de l’horizontale.',
        }
      : {}),
  };
}

function evaluateLowBackLimitation(
  ex: ExerciceCatalogItem,
  muscles: ReturnType<typeof getMuscleRoles>,
  nameNorm: string,
  instrNorm: string,
): ExerciseLimitationAssessment {
  const combined = `${nameNorm} ${instrNorm}`;
  const eq = ex.materiel;
  const reasons: string[] = [];
  const state: { verdict: SafetyVerdict } = { verdict: 'compatible' };

  const escalate = (next: SafetyVerdict, reason: string) => {
    state.verdict = worstVerdict(state.verdict, next);
    if (!reasons.includes(reason)) reasons.push(reason);
  };

  if (muscles.primary.has('Lombaires')) {
    escalate(
      'incompatible',
      'Sollicite directement les lombaires comme muscle principal.',
    );
  }

  // Heavy spinal shear / hip hinge / axial barbell squats / unsupported bent-over rows
  if (
    /\b(deadlift|souleve de terre|rack pull|good morning|hyperextension|back extension)\b/.test(
      combined,
    ) &&
    eq !== 'Machine guidée'
  ) {
    escalate(
      'incompatible',
      'Flexion-extension de hanche sous tension impliquant un cisaillement ou maintien lombaire élevé.',
    );
  }

  const hasChestSupport =
    /\b(chest supported|incline|sur banc incline|banc incline|assis avec dossier|contre le dossier)\b/.test(
      combined,
    );
  const isSeatedLightBentOverArmWork =
    /\b(bent-over|bent over)\b/.test(nameNorm) &&
    /\bseated\b/.test(nameNorm) &&
    eq === 'Haltères' &&
    ex.categorie === 'Bras';

  if (isSeatedLightBentOverArmWork) {
    escalate(
      'prudence',
      'Travail des bras assis buste penché : conserver le dos neutre et une charge modérée.',
    );
  } else if (
    /\b(bent-over|bent over|pendlay|t-bar|rowing barre)\b/.test(nameNorm) &&
    !hasChestSupport &&
    eq !== 'Machine guidée'
  ) {
    escalate(
      'incompatible',
      'Rowing buste penché sans appui thoracique maintenant les lombaires en porte-à-faux.',
    );
  }

  if (
    /\b(squat|fente|lunge|thruster|clean|snatch|swing|turkish get)\b/.test(nameNorm) &&
    isFreeAxialOrHeavyEquipment(eq)
  ) {
    escalate(
      'incompatible',
      `Compression axiale ou contrôle lombaire exigeant avec charge libre (${eq}).`,
    );
  }

  if (
    eq === 'Roue abdominale' ||
    /\b(rollerout|rollout|ab wheel|roue abdominale|sit-up|sit up|v-up|jackknife|dragon flag|kipping)\b/.test(
      combined,
    )
  ) {
    escalate(
      'incompatible',
      'Mouvement exposant à une hyperextension, un fouetté ou une flexion répétée du bas du dos.',
    );
  }

  if (
    muscles.secondary.has('Lombaires') &&
    (isFreeAxialOrHeavyEquipment(eq) || isBallisticOrHighImpact(nameNorm, instrNorm, eq))
  ) {
    escalate(
      'incompatible',
      `Les lombaires interviennent en secondaire sous charge libre/balistique (${eq}).`,
    );
  }

  // Prudence cases: gymnastics levers, asymmetric anti-rotation, secondary lumbar involvement, forward lean cues
  if (
    /\b(back lever|front lever|skin the cat|muscle[- ]?up|shoulder tap|chest tap)\b/.test(
      nameNorm,
    ) ||
    /\b(full |straddle |lean |frog )?(planche|maltese)\b/.test(nameNorm) ||
    ((eq === 'Poids du corps' || eq === 'Lesté') &&
      /\b((one|single) (arm|hand) (pull[- ]?up|chin[- ]?up|push[- ]?up|dip)|archer (pull[- ]?up|push[- ]?up))\b/.test(
        nameNorm,
      ))
  ) {
    escalate(
      'prudence',
      'Gainage intense ou asymétrique exigeant un verrouillage strict du bassin pour protéger les lombaires.',
    );
  }

  if (muscles.secondary.has('Lombaires')) {
    escalate(
      'prudence',
      'Sollicite les lombaires en muscle secondaire (maintien du gainage nécessaire).',
    );
  }

  if (
    /\b(penche-toi|penche toi|buste penche|hanches vers l'arriere|dos droit|bas du dos)\b/.test(
      instrNorm,
    )
  ) {
    escalate(
      'prudence',
      'Les instructions demandent un buste penché ou un contrôle strict du placement lombaire.',
    );
  }

  if (
    (eq === 'Presse / Traîneau' || eq === 'Smith machine') &&
    ex.categorie === 'Cuisses & Fessiers'
  ) {
    escalate(
      'prudence',
      'Mouvement guidé des membres inférieurs : veiller à ne pas décoller ni arrondir le bas du dos en fin de descente.',
    );
  }

  if (/\b(twist|rotation)\b/.test(nameNorm) && ex.categorie === 'Abdominaux') {
    escalate(
      'prudence',
      'Rotation du tronc : limiter l’amplitude et garder le bassin fixe pour protéger les lombaires.',
    );
  }

  return {
    limitation: 'bas_du_dos',
    limitationLabel: LIMITATION_LABELS.bas_du_dos,
    verdict: state.verdict,
    reasons,
    ...(state.verdict === 'prudence'
      ? {
          cautionAdvice:
            'Garde le bassin verrouillé contre le dossier ou en position neutre, charge modérée et arrêt immédiat en cas de tension lombaire.',
        }
      : {}),
  };
}

function evaluateKneeLimitation(
  ex: ExerciceCatalogItem,
  muscles: ReturnType<typeof getMuscleRoles>,
  nameNorm: string,
  instrNorm: string,
): ExerciseLimitationAssessment {
  const combined = `${nameNorm} ${instrNorm}`;
  const eq = ex.materiel;
  const reasons: string[] = [];
  const state: { verdict: SafetyVerdict } = { verdict: 'compatible' };

  const escalate = (next: SafetyVerdict, reason: string) => {
    state.verdict = worstVerdict(state.verdict, next);
    if (!reasons.includes(reason)) reasons.push(reason);
  };

  // High impact / plyometric knee loads
  if (
    isBallisticOrHighImpact(nameNorm, instrNorm, eq) &&
    (ex.categorie === 'Cuisses & Fessiers' ||
      ex.categorie === 'Cardio' ||
      ex.categorie === 'Mollets' ||
      muscles.all.has('Quadriceps') ||
      muscles.all.has('Mollets'))
  ) {
    escalate(
      'incompatible',
      'Exercice sauté, pliométrique ou à impact élevé générant de fortes forces de réception sur les genoux.',
    );
  }

  const isJumpOrLowerRope =
    eq === 'Corde' &&
    (ex.categorie === 'Cardio' ||
      ex.categorie === 'Cuisses & Fessiers' ||
      /\b(jump|saut|saute|sautee|skip|double under)\b/.test(combined));

  if (eq === 'Escalier / Stepmill' || isJumpOrLowerRope) {
    escalate(
      'incompatible',
      `Matériel à impact ou flexions répétées continues sur le genou (${eq}).`,
    );
  }

  // Deep / single-leg / open-chain heavy patellofemoral stress
  if (/\b(sissy|pistol|one leg squat|single leg squat|shrimp squat|skater squat)\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Flexion unilatérale ou en cisaillement antérieur extrême sur l’articulation du genou.',
    );
  }

  if (
    /\b(squat|squatting)\b/.test(nameNorm) &&
    (isFreeAxialOrHeavyEquipment(eq) || eq === 'Smith machine' || eq === 'Presse / Traîneau')
  ) {
    escalate(
      'incompatible',
      `Squat chargé (${eq}) imposant une compression fémoro-patellaire élevée.`,
    );
  }

  if (/\b(leg extension)\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Extension de genou en chaîne ouverte générant un fort cisaillement antérieur sur le tendon rotulien.',
    );
  }

  if (
    /\b(lunge|fente|split squat|step up|step-up)\b/.test(nameNorm) &&
    (isFreeAxialOrHeavyEquipment(eq) || eq === 'Haltères' || eq === 'Smith machine')
  ) {
    escalate(
      'incompatible',
      `Fente ou montée chargée (${eq}) à forte contrainte sur le genou avant.`,
    );
  }

  // Prudence cases: quadriceps involvement at bodyweight / leg press / leg curl / kneeling posture
  if (muscles.primary.has('Quadriceps') || muscles.secondary.has('Quadriceps')) {
    escalate(
      'prudence',
      'Sollicite les quadriceps et implique une flexion/extension active du genou.',
    );
  }

  if (/\b(leg curl|ischio|hamstring curl)\b/.test(nameNorm)) {
    escalate(
      'prudence',
      'Flexion du genou contre résistance : surveiller le confort articulaire en fin de course.',
    );
  }

  if (/\b(kneeling|on knee|sur les genoux|a genoux)\b/.test(combined)) {
    escalate(
      'prudence',
      'Appui direct sur les genoux mentionné dans l’exercice (prévoir tapis épais ou variante sans appui rotulien).',
    );
  }

  if (eq === 'Vélo stationnaire' || eq === 'Vélo elliptique') {
    escalate(
      'prudence',
      'Pédalage/mouvement cyclique du genou : régler la hauteur de selle pour éviter une flexion excessive.',
    );
  }

  return {
    limitation: 'genoux',
    limitationLabel: LIMITATION_LABELS.genoux,
    verdict: state.verdict,
    reasons,
    ...(state.verdict === 'prudence'
      ? {
          cautionAdvice:
            'Réduis l’amplitude de flexion (reste dans la zone indolore), garde l’alignement genou-orteils et privilégie un tempo contrôlé.',
        }
      : {}),
  };
}

function evaluateWristElbowLimitation(
  ex: ExerciceCatalogItem,
  muscles: ReturnType<typeof getMuscleRoles>,
  nameNorm: string,
  instrNorm: string,
): ExerciseLimitationAssessment {
  const combined = `${nameNorm} ${instrNorm}`;
  const eq = ex.materiel;
  const reasons: string[] = [];
  const state: { verdict: SafetyVerdict } = { verdict: 'compatible' };

  const escalate = (next: SafetyVerdict, reason: string) => {
    state.verdict = worstVerdict(state.verdict, next);
    if (!reasons.includes(reason)) reasons.push(reason);
  };

  if (ex.categorie === 'Avant-bras' || muscles.primary.has('Avant-bras')) {
    escalate(
      'incompatible',
      'Sollicitation directe des fléchisseurs/extenseurs du poignet et de l’avant-bras en muscle principal.',
    );
  }

  if (/\b(wrist|poignet|pronation|supination|finger curl|gripless)\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Mouvement ciblant directement le poignet ou la préhension sous tension.',
    );
  }

  if (/\b(skull crusher|barre au front|french press)\b/.test(combined)) {
    escalate(
      'incompatible',
      'Forte contrainte en flexion sur les coudes (barre au front / skull crusher).',
    );
  }

  if (/\b(dip|dips)\b/.test(nameNorm) && !isGuidedOrControlledEquipment(eq)) {
    escalate(
      'incompatible',
      'Dips non assistés exerçant une forte pression en extension sur les poignets et les coudes.',
    );
  }

  // Straight-arm calisthenics & high wrist/elbow torque (Back Lever, Planche, Muscle-Up, One Arm bodyweight, Shoulder Tap Push-Up)
  if (/\bback lever\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Back Lever : tension extrême sur le tendon du coude (biceps distal) et les poignets bras tendus.',
    );
  }

  if (/\b(full |straddle |lean |frog )?(planche|maltese)\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Planche / Maltese : poids du corps complet en hyperextension maximale du poignet et verrouillage du coude.',
    );
  }

  if (/\bmuscle[- ]?up\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Muscle-Up : transition dynamique à fort impact sur les coudes et prise forcée (false grip) sur les poignets.',
    );
  }

  if (
    (eq === 'Poids du corps' || eq === 'Lesté') &&
    /\b((one|single) (arm|hand) (pull[- ]?up|chin[- ]?up|push[- ]?up|dip)|archer (pull[- ]?up|push[- ]?up))\b/.test(
      nameNorm,
    )
  ) {
    escalate(
      'incompatible',
      'Traction, pompe ou dip unilatéral imposant tout le poids du corps sur un seul poignet et un seul coude.',
    );
  }

  if (/\b(shoulder tap|chest tap)\b/.test(nameNorm) && /\b(push[- ]?up|pompe)\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Pompe avec décollement d’une main reportant dynamiquement la charge sur un seul poignet en extension.',
    );
  }

  if (
    /\b(handstand|poirier|clap push|pompe claquee|plyo push|drop push|depth jump|fingertip)\b/.test(
      combined,
    )
  ) {
    escalate(
      'incompatible',
      'Appui ou impact majeur en hyperextension sur les poignets et les coudes.',
    );
  }

  if (
    (eq === 'Barre' || eq === 'Barre olympique') &&
    (ex.categorie === 'Bras' || /\b(curl|upright row|clean|snatch)\b/.test(nameNorm))
  ) {
    escalate(
      'incompatible',
      'Barre droite imposant une supination ou pronation forcée des poignets et une tension élevée sur les coudes.',
    );
  }

  // Prudence cases: Front Lever / Skin the cat / Guillotine / Shoulder Tap / Bras / forearm secondary / push-ups
  if (/\b(front lever|skin the cat)\b/.test(nameNorm)) {
    escalate(
      'prudence',
      'Suspension bras tendus exigeante pour la préhension, les poignets et les coudes.',
    );
  }

  if (/\bguillotine\b/.test(nameNorm)) {
    escalate(
      'prudence',
      'Développé guillotine avec coudes écartés sous charge : surveiller poignets et coudes.',
    );
  }

  if (/\b(shoulder tap|chest tap)\b/.test(nameNorm)) {
    escalate(
      'prudence',
      'Appui dynamique alterné sur une main sollicitant les poignets en extension.',
    );
  }

  const isForearmPushUp =
    /\b(lower arms|avant-bras sur le sol|elbow lift - reverse push-up)\b/.test(combined);

  if (ex.categorie === 'Bras' || muscles.primary.has('Biceps') || muscles.primary.has('Triceps')) {
    escalate(
      'prudence',
      'Travail direct des bras impliquant une flexion/extension répétée du coude.',
    );
  } else if (muscles.secondary.has('Avant-bras')) {
    escalate(
      'prudence',
      'Implique la préhension et l’avant-bras en muscle secondaire (poignets/coudes sollicités).',
    );
  } else if (
    (/\b(push[- ]?up|pompe)\b/.test(nameNorm) && !isForearmPushUp) ||
    (/\b(paumes au sol|mains au sol|mains a plat|en appui sur les mains|en prise)\b/.test(
      instrNorm,
    ) &&
      (ex.categorie === 'Abdominaux' || ex.categorie === 'Pectoraux'))
  ) {
    escalate(
      'prudence',
      'Appui sur les mains ou en pompe sollicitant les poignets en extension et les coudes.',
    );
  }

  return {
    limitation: 'poignets_coudes',
    limitationLabel: LIMITATION_LABELS.poignets_coudes,
    verdict: state.verdict,
    reasons,
    ...(state.verdict === 'prudence'
      ? {
          cautionAdvice:
            'Privilégie une prise neutre (haltères, corde ou poignée), garde les poignets alignés et évite le verrouillage brutal des coudes.',
        }
      : {}),
  };
}

function evaluateCervicalLimitation(
  ex: ExerciceCatalogItem,
  muscles: ReturnType<typeof getMuscleRoles>,
  nameNorm: string,
  instrNorm: string,
): ExerciseLimitationAssessment {
  const combined = `${nameNorm} ${instrNorm}`;
  const eq = ex.materiel;
  const reasons: string[] = [];
  const state: { verdict: SafetyVerdict } = { verdict: 'compatible' };

  const escalate = (next: SafetyVerdict, reason: string) => {
    state.verdict = worstVerdict(state.verdict, next);
    if (!reasons.includes(reason)) reasons.push(reason);
  };

  if (ex.categorie === 'Cou' || muscles.all.has('Cou')) {
    escalate(
      'incompatible',
      'Exercice sollicitant directement la musculature du cou et le rachis cervical.',
    );
  }

  if (/\bguillotine\b/.test(nameNorm)) {
    escalate(
      'incompatible',
      'Développé guillotine : barre descendue directement vers le cou/nuque (risque de tension ou hyperextension cervicale).',
    );
  }

  const isTricepsOrPullover = /\b(tricep|triceps|pullover)\b/.test(nameNorm);
  if (
    (/\b(behind neck|behind head)\b/.test(nameNorm) && !isTricepsOrPullover) ||
    ((ex.categorie === 'Épaules' || ex.categorie === 'Dos') &&
      /\b(behind neck|behind head|derriere la tete|derriere ta tete|derriere la nuque|nuque)\b/.test(
        combined,
      ))
  ) {
    escalate(
      'incompatible',
      'Mouvement passant derrière la tête/nuque (contrainte cervicale directe).',
    );
  }

  if (
    /\b(shrug|haussement|upright row|tirage menton|neck|handstand|poirier|bridge on head)\b/.test(
      nameNorm,
    ) ||
    muscles.primary.has('Trapèzes')
  ) {
    escalate(
      'incompatible',
      'Forte traction/compression sur les trapèzes supérieurs et la charnière cervicale.',
    );
  }

  if (
    (eq === 'Barre' || eq === 'Barre olympique') &&
    /\b(back squat|full squat|high bar|low bar|good morning)\b/.test(nameNorm)
  ) {
    escalate(
      'incompatible',
      'Barre appuyée sur le haut du dos près de la base cervicale.',
    );
  }

  if (
    ex.categorie === 'Abdominaux' &&
    /\b(mains derriere la tete|derriere ta tete|derriere la nuque|relever la tete|rentre le menton)\b/.test(
      instrNorm,
    )
  ) {
    escalate(
      'incompatible',
      'Les instructions impliquent de placer les mains derrière la tête ou de fléchir la nuque.',
    );
  }

  // Prudence cases: gymnastics skills, trapezius secondary, overhead work, supine ab crunch without neck pull
  if (
    /\b(back lever|front lever|skin the cat|muscle[- ]?up)\b/.test(nameNorm) ||
    /\b(full |straddle |lean |frog )?(planche|maltese)\b/.test(nameNorm)
  ) {
    escalate(
      'prudence',
      'Figure de gainage ou suspension intense sollicitant la ceinture scapulaire et la nuque (éviter de crisper les cervicales).',
    );
  }

  if (isTricepsOrPullover && /\b(behind neck|behind head)\b/.test(nameNorm)) {
    escalate(
      'prudence',
      'Extension triceps derrière la tête : garder la tête posée et la nuque neutre sans pousser contre l’appui.',
    );
  }

  if (muscles.secondary.has('Trapèzes')) {
    escalate(
      'prudence',
      'Sollicite les trapèzes en secondaire (surveiller l’absence de crispation des épaules/nuque).',
    );
  }

  if (
    ex.categorie === 'Épaules' &&
    /\b(press|developpe|raise|elevation|face pull)\b/.test(nameNorm)
  ) {
    escalate(
      'prudence',
      'Travail des épaules pouvant recruter les trapèzes supérieurs : maintenir la nuque relâchée et alignée.',
    );
  }

  if (
    ex.categorie === 'Abdominaux' &&
    /\b(allonge-toi sur le dos|allonge sur le dos|crunch|sit-up|relev)\b/.test(combined)
  ) {
    escalate(
      'prudence',
      'Mouvement abdominal dorsal : ne jamais tirer sur la nuque, garder le regard vers le plafond.',
    );
  }

  return {
    limitation: 'cervicales',
    limitationLabel: LIMITATION_LABELS.cervicales,
    verdict: state.verdict,
    reasons,
    ...(state.verdict === 'prudence'
      ? {
          cautionAdvice:
            'Garde la tête dans le prolongement de la colonne, épaules basses, sans jamais tirer sur la nuque.',
        }
      : {}),
  };
}

export function assessExerciseSafety(
  exercise: ExerciceCatalogItem,
  limitations: PhysicalLimitation[] = [],
): ExerciseSafetyReport {
  const uniqueLimitations = Array.from(new Set(limitations));
  if (uniqueLimitations.length === 0) {
    return {
      exerciseId: exercise.id,
      verdict: 'compatible',
      assessments: [],
      blockedBy: [],
      cautionFor: [],
      reasons: [],
      cautionAdvices: [],
      summaryReason: '',
      requiresExplicitValidation: false,
    };
  }

  const muscles = getMuscleRoles(exercise);
  const nameNorm = normalizeText(exercise.nom);
  const instrNorm = normalizeText((exercise.instructionsFr ?? []).join(' '));

  const assessments: ExerciseLimitationAssessment[] = uniqueLimitations.map((lim) => {
    switch (lim) {
      case 'epaules':
        return evaluateShoulderLimitation(exercise, muscles, nameNorm, instrNorm);
      case 'bas_du_dos':
        return evaluateLowBackLimitation(exercise, muscles, nameNorm, instrNorm);
      case 'genoux':
        return evaluateKneeLimitation(exercise, muscles, nameNorm, instrNorm);
      case 'poignets_coudes':
        return evaluateWristElbowLimitation(exercise, muscles, nameNorm, instrNorm);
      case 'cervicales':
        return evaluateCervicalLimitation(exercise, muscles, nameNorm, instrNorm);
    }
  });

  let overall: SafetyVerdict = 'compatible';
  const blockedBy: PhysicalLimitation[] = [];
  const cautionFor: PhysicalLimitation[] = [];
  const reasons: string[] = [];
  const cautionAdvices: string[] = [];

  for (const a of assessments) {
    overall = worstVerdict(overall, a.verdict);
    if (a.verdict === 'incompatible') {
      blockedBy.push(a.limitation);
    } else if (a.verdict === 'prudence') {
      cautionFor.push(a.limitation);
    }
    for (const r of a.reasons) {
      if (!reasons.includes(r)) reasons.push(r);
    }
    if (a.cautionAdvice && !cautionAdvices.includes(a.cautionAdvice)) {
      cautionAdvices.push(a.cautionAdvice);
    }
  }

  let summaryReason = '';
  if (overall === 'incompatible') {
    const labels = blockedBy.map((l) => LIMITATION_LABELS[l]).join(', ');
    summaryReason = `Exclu automatiquement (${labels}) : ${reasons[0] ?? 'contrainte articulaire importante.'}`;
  } else if (overall === 'prudence') {
    const labels = cautionFor.map((l) => LIMITATION_LABELS[l]).join(', ');
    summaryReason = `Prudence requise (${labels}) : ${reasons[0] ?? 'validation explicite nécessaire.'}`;
  }

  return {
    exerciseId: exercise.id,
    verdict: overall,
    assessments,
    blockedBy,
    cautionFor,
    reasons,
    cautionAdvices,
    summaryReason,
    requiresExplicitValidation: overall === 'prudence',
  };
}

export function isExerciseCompatibleForAutoGeneration(
  exercise: ExerciceCatalogItem,
  limitations: PhysicalLimitation[] = [],
  validatedCautionIds?: ReadonlySet<number>,
): boolean {
  const report = assessExerciseSafety(exercise, limitations);
  if (report.verdict === 'compatible') return true;
  if (report.verdict === 'prudence' && validatedCautionIds?.has(exercise.id)) {
    return true;
  }
  return false;
}

export function getValidatedCautionSet(profile?: Partial<UserProfile>): Set<number> {
  return new Set(profile?.validatedCautionExerciseIds ?? []);
}
