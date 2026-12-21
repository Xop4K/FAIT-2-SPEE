import type {
  EquipmentPreferenceCategory,
  ExerciceCatalogItem,
  ExerciceMuscle,
} from '../types/workout';
import catalogueFullRaw from './catalogue_full.json';

const asset = (relativePath: string) => `${import.meta.env?.BASE_URL ?? '/'}${relativePath}`;

export const MUSCLE_ICON_MAP: Record<string, string> = {
  pectoraux: asset('assets/icons/pectoraux.svg'),
  'épaules': asset('assets/icons/deltoides.svg'),
  'epaules': asset('assets/icons/deltoides.svg'),
  'deltoïdes': asset('assets/icons/deltoides.svg'),
  biceps: asset('assets/icons/biceps.svg'),
  triceps: asset('assets/icons/triceps.svg'),
  quadriceps: asset('assets/icons/quadriceps.svg'),
  'ischio-jambiers': asset('assets/icons/ischio_jambiers.svg'),
  fessiers: asset('assets/icons/grand_fessier.svg'),
  abducteurs: asset('assets/icons/abducteurs.svg'),
  abducteur: asset('assets/icons/abducteurs.svg'),
  abdominaux: asset('assets/icons/grand_droit_abdomen.svg'),
  mollets: asset('assets/icons/mollets.svg'),
  'avant-bras': asset('assets/icons/avant_bras.svg'),
  adducteurs: asset('assets/icons/adducteurs.svg'),
  lombaires: asset('assets/icons/lombaires.svg'),
  'trapèzes': asset('assets/icons/trapeze.svg'),
  'trapèze supérieur': asset('assets/icons/trapeze_superieur.svg'),
  'rhomboïdes': asset('assets/icons/rhomboides.svg'),
  rhomboides: asset('assets/icons/rhomboides.svg'),
  dos: asset('assets/icons/dorsaux.svg'),
  dorsaux: asset('assets/icons/dorsaux.svg'),
  'grand dorsal': asset('assets/icons/dorsaux.svg'),
  cardio: asset('assets/icons/coeur.svg'),
  coeur: asset('assets/icons/coeur.svg'),
  'cœur': asset('assets/icons/coeur.svg'),
  cou: asset('assets/icons/cou.svg'),
  'grand dentelé': asset('assets/icons/grand_dentele.svg'),
  'grand dentele': asset('assets/icons/grand_dentele.svg'),
};

export function getMuscleIconPath(muscleName: string): string | null {
  const key = muscleName.trim().toLowerCase();
  return MUSCLE_ICON_MAP[key] ?? null;
}

export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

interface CompactCatalogueEntry {
  id: number;
  n: string;
  c: string;
  eq: string;
  ms: Array<{ m: string; r: number }>;
  im: string;
  gf: string;
  st: string[];
}

export const CATALOGUE_MEDIA_BASE_URL =
  'https://raw.githubusercontent.com/Xop4K/FAIT-2-SPEE_CATALOGUE/main';

export const HAS_LOCAL_CATALOGUE_MEDIA: boolean =
  import.meta.env?.VITE_HAS_LOCAL_CATALOGUE_MEDIA === 'true' ||
  (typeof __HAS_LOCAL_CATALOGUE_MEDIA__ === 'boolean' && __HAS_LOCAL_CATALOGUE_MEDIA__);

export interface ResolvedCatalogueMediaUrls {
  illustration: string;
  fallbackIllustration: string;
  illustrationFallbacks: string[];
  previewImage: string;
  fallbackPreviewImage: string;
  previewFallbacks: string[];
}

export function resolveCatalogueMediaUrls(
  imPath: string,
  gfPath: string,
  hasLocalMedia: boolean = HAS_LOCAL_CATALOGUE_MEDIA,
  baseUrl: string = import.meta.env?.BASE_URL ?? '/',
): ResolvedCatalogueMediaUrls {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const cleanGifPath = gfPath.replace(/^\/+/, '');
  const cleanImgPath = imPath.replace(/^\/+/, '');

  const localGif = `${normalizedBase}assets/catalogue/${cleanGifPath}`;
  const localImg = `${normalizedBase}assets/catalogue/${cleanImgPath}`;
  const remoteGif = `${CATALOGUE_MEDIA_BASE_URL}/${cleanGifPath}`;
  const remoteImg = `${CATALOGUE_MEDIA_BASE_URL}/${cleanImgPath}`;

  if (hasLocalMedia) {
    return {
      illustration: localGif,
      fallbackIllustration: remoteGif,
      illustrationFallbacks: [remoteGif, localImg, remoteImg],
      previewImage: localImg,
      fallbackPreviewImage: remoteImg,
      previewFallbacks: [remoteImg, localGif, remoteGif],
    };
  }

  return {
    illustration: remoteGif,
    fallbackIllustration: remoteImg,
    illustrationFallbacks: [remoteImg],
    previewImage: remoteImg,
    fallbackPreviewImage: remoteGif,
    previewFallbacks: [remoteGif],
  };
}

const RDL_HAMSTRING_NAME_REGEX =
  /\b(romanian deadlift|stiff[- ]?leg(?:ged)? deadlift|straight[- ]?leg(?:ged)? deadlift|stiff[- ]?leg good morning)\b/i;

const STRAIGHT_ARM_LAT_NAME_REGEX = /\b(straight[- ]?arm|cable incline pushdown)\b/i;

const LEG_PRESS_OR_SLED_HACK_REGEX =
  /\b(leg (?:wide )?press|sled closer hack squat|sled hack squat|sled lying squat|smith hack squat)\b/i;

const KNEE_DOMINANT_SQUAT_NAME_REGEX =
  /\b(front (?:chest |clean[- ]?grip )?squat|high bar squat|full squat|narrow stance squat|speed squat|goblet squat|frankenstein squat|barbell hack squat|smith full squat|smith squat|dumbbell bench squat|dumbbell squat|weighted squat|band squat|single leg squat|one leg squat|pistol squat)\b/i;

const KNEELING_SQUAT_NAME_REGEX = /\bsquat\b.*\(on knees\)|\bkneeling jump squat\b/i;

export const COMPOUND_EXERCISE_HINT_REGEX =
  /\b(squat|deadlift|soulevé|bench|développé|press|row|tirage|pulldown|pull-up|pull up|chin-up|chin up|lunge|fente|dip|hip thrust|glute bridge|leg press|push-up|pompe|clean|snatch|thruster|good morning|muscle-up|muscle up|hyperextension|back extension|hip extension|step-up|step up)\b/i;

export const ISOLATION_EXERCISE_HINT_REGEX =
  /\b(curl|pushdown|kickback|raise|lateral|front raise|fly|crossovers?|cross-overs?|french press|crunch|sit-up|calf|shrug|wrist|abduction|adduction|écarté|élévation|mollet|leg extension|leg curl|lying femoral|triceps? extension|lying extension|overhead.*extension|skull ?crusher|skull press|pec deck|pull[- ]?apart|plank|gainage|skier|round arm|triceps press)\b/i;

export function isCompoundExerciseItem(ex: {
  nom: string;
  categorie?: string;
  muscles: ReadonlyArray<Pick<ExerciceMuscle, 'muscle' | 'role'>>;
  instructionsFr?: ReadonlyArray<string>;
}): boolean {
  const name = ex.nom.toLowerCase();
  const cat = ex.categorie ?? '';

  // 1. Explicit single-joint / isolation overrides verified against real movement mechanics
  if (
    (/\bstraight[- ]?arm\b/i.test(name) && !/\bto press\b/i.test(name)) ||
    /\bcable incline pushdown\b/i.test(name)
  ) {
    return false;
  }
  if (/\bpullover\b/i.test(name) && !/\bto press\b/i.test(name)) {
    return false;
  }
  if ((cat === 'Mollets' || /\b(calf|mollet)\b/i.test(name)) && !/\bbox jump\b/i.test(name)) {
    return false;
  }
  if (
    cat === 'Abdominaux' &&
    !/\b(lunge|fente|squat|thruster|clean|snatch)\b/i.test(name)
  ) {
    return false;
  }
  if (
    cat === 'Bras' &&
    /\b(pulldown|curl|pushdown|extension|kickback|skull press|triceps press|french press)\b/i.test(
      name,
    )
  ) {
    return false;
  }
  if (/\bfarmers?\s*walk\b/i.test(name)) {
    return false;
  }
  if (/\bpelvic tilt\b/i.test(name) && !/\bbridge\b/i.test(name)) {
    return false;
  }
  if (
    ISOLATION_EXERCISE_HINT_REGEX.test(name) &&
    !/\b(lunge|squat|thruster|clean|snatch|bench press|hammer press|floor press|push-up)\b/i.test(
      name,
    ) &&
    !(
      !/\bcross[- ]?over\b/i.test(name) &&
      /\b(pulldown|high row)\b/i.test(name)
    )
  ) {
    return false;
  }

  // 2. Multi-joint compound lifts (including chest/close-grip presses & dips)
  if (COMPOUND_EXERCISE_HINT_REGEX.test(name)) {
    return true;
  }

  // 3. Fallback on normalized muscles
  const secondaryCount = ex.muscles.filter((m) => m.role === 'secondaire').length;
  return secondaryCount >= 1 || ex.muscles.length >= 2;
}

function normalizeEntryMuscles(entry: CompactCatalogueEntry): ExerciceMuscle[] {
  let muscles: ExerciceMuscle[] = entry.ms.map(
    (item): ExerciceMuscle => ({
      muscle: item.m,
      role: item.r === 1 ? 'principal' : 'secondaire',
    }),
  );

  const lowerName = entry.n.toLowerCase();
  const fullText = `${entry.n} ${entry.st.join(' ')}`.toLowerCase();

  // 1. Mollets: calf raises/presses/stretches (excluding plyo Box Jump) never dynamically work hamstrings/glutes/quads
  if (entry.c === 'Mollets' && !/\bbox jump\b/i.test(lowerName)) {
    muscles = muscles.filter(
      (m) =>
        m.role === 'principal' ||
        (m.muscle !== 'Ischio-jambiers' &&
          m.muscle !== 'Fessiers' &&
          m.muscle !== 'Quadriceps'),
    );
  }

  // 2. Abdominaux: pure trunk/hip-flexion ab exercises falsely list Quadriceps (rectus femoris / psoas confusion),
  //    except true squat/lunge/step movements verified in instructions
  if (
    entry.c === 'Abdominaux' &&
    !/\b(lunge|fente|squat|step|jump|saut)\b/i.test(fullText)
  ) {
    muscles = muscles.filter(
      (m) => m.role === 'principal' || m.muscle !== 'Quadriceps',
    );
  }

  // 3. Dos straight-arm shoulder extensions (Straight Arm Pulldown / Cable Incline Pushdown):
  //    elbows stay extended/fixed -> remove Biceps and ensure Triceps (long head) + Épaules secondary
  if (
    entry.c === 'Dos' &&
    STRAIGHT_ARM_LAT_NAME_REGEX.test(lowerName) &&
    (/bras tendus|tendant tes coudes/.test(fullText) || entry.id === 10172)
  ) {
    muscles = muscles.filter((m) => m.muscle !== 'Biceps');
    if (!muscles.some((m) => m.muscle === 'Triceps')) {
      muscles.push({ muscle: 'Triceps', role: 'secondaire' });
    }
    if (!muscles.some((m) => m.muscle === 'Épaules')) {
      muscles.push({ muscle: 'Épaules', role: 'secondaire' });
    }
  }

  // 4. Romanian Deadlifts & Stiff/Straight-Leg Deadlifts: verified hamstring hinge target in instructions
  if (
    entry.c === 'Cuisses & Fessiers' &&
    RDL_HAMSTRING_NAME_REGEX.test(lowerName) &&
    !/abductor|adductor/i.test(lowerName) &&
    /ischio-jambiers/.test(fullText)
  ) {
    const existing = muscles.filter(
      (m) => m.muscle !== 'Ischio-jambiers' && m.muscle !== 'Fessiers' && m.muscle !== 'Lombaires',
    );
    const hasGlutes = muscles.some((m) => m.muscle === 'Fessiers');
    const hasLowerBack = muscles.some((m) => m.muscle === 'Lombaires');
    muscles = [
      { muscle: 'Ischio-jambiers', role: 'principal' },
      ...(hasGlutes ? [{ muscle: 'Fessiers', role: 'secondaire' as const }] : []),
      ...(hasLowerBack ? [{ muscle: 'Lombaires', role: 'secondaire' as const }] : []),
      ...existing.map((m) => ({ ...m, role: 'secondaire' as const })),
    ];
  }

  // 5. Kneeling squat variations (e.g. 10102 Barbell Squat (On Knees)): verified kneeling hip-hinge -> Fessiers principal, Quadriceps secondary
  if (
    entry.c === 'Cuisses & Fessiers' &&
    KNEELING_SQUAT_NAME_REGEX.test(lowerName) &&
    /genoux/.test(fullText)
  ) {
    const others = muscles.filter(
      (m) => m.muscle !== 'Fessiers' && m.muscle !== 'Quadriceps',
    );
    muscles = [
      { muscle: 'Fessiers', role: 'principal' },
      { muscle: 'Quadriceps', role: 'secondaire' },
      ...others.map((m) => ({ ...m, role: 'secondaire' as const })),
    ];
  }

  // 6. Leg Presses, Machine/Sled/Smith Hack Squats & verified standing knee-dominant Squats:
  //    Quadriceps must be 'principal' while preserving Fessiers involvement as 'secondaire'
  if (
    entry.c === 'Cuisses & Fessiers' &&
    !KNEELING_SQUAT_NAME_REGEX.test(lowerName) &&
    (LEG_PRESS_OR_SLED_HACK_REGEX.test(lowerName) ||
      (KNEE_DOMINANT_SQUAT_NAME_REGEX.test(lowerName) &&
        !/\b(plyo|jump|supported|bosu|reach|band squat row)\b/i.test(lowerName)))
  ) {
    const others = muscles.filter((m) => m.muscle !== 'Quadriceps');
    const hasGlutes = others.some((m) => m.muscle === 'Fessiers');
    muscles = [
      { muscle: 'Quadriceps', role: 'principal' },
      ...(hasGlutes ? [] : [{ muscle: 'Fessiers', role: 'secondaire' as const }]),
      ...others.map((m) => ({ ...m, role: 'secondaire' as const })),
    ];
  }

  const hasMuscle = (m: string) => muscles.some((item) => item.muscle === m);
  if (/lunge|squat|squatting|step up|thruster/.test(lowerName) && entry.c !== 'Mollets') {
    if (!hasMuscle('Quadriceps')) muscles.push({ muscle: 'Quadriceps', role: 'secondaire' });
    if (!hasMuscle('Fessiers')) muscles.push({ muscle: 'Fessiers', role: 'secondaire' });
  }
  if (/bowling|plank|twist/.test(lowerName) && !hasMuscle('Abdominaux')) {
    muscles.push({ muscle: 'Abdominaux', role: 'secondaire' });
  }

  return muscles;
}

const IMPORTED_EXERCICES_CATALOG: ExerciceCatalogItem[] = (
  catalogueFullRaw as CompactCatalogueEntry[]
).map((entry) => {
  const media = resolveCatalogueMediaUrls(entry.im, entry.gf);
  const muscles = normalizeEntryMuscles(entry);

  return {
    id: entry.id,
    nom: entry.n,
    materiel: entry.eq,
    categorie: entry.c,
    ...media,
    muscles,
    instructionsFr: entry.st,
  };
});

export const EXERCICES_CATALOG: ExerciceCatalogItem[] = IMPORTED_EXERCICES_CATALOG;

export const EXERCICES_BY_ID = new Map<number, ExerciceCatalogItem>(
  EXERCICES_CATALOG.map((e) => [e.id, e]),
);

export const EXERCICES_BY_NAME = new Map<string, ExerciceCatalogItem>(
  EXERCICES_CATALOG.map((e) => [e.nom.toLowerCase(), e]),
);

export const CATALOG_CATEGORIES: string[] = [
  'Pectoraux',
  'Dos',
  'Épaules',
  'Bras',
  'Cuisses & Fessiers',
  'Abdominaux',
  'Mollets',
  'Avant-bras',
  'Cardio',
  'Cou',
];

export const CATALOG_MUSCLES: string[] = Array.from(
  new Set(EXERCICES_CATALOG.flatMap((ex) => ex.muscles.map((m) => m.muscle))),
).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));

export interface SalleEquipmentOption {
  name: string;
  hint?: string;
  count: number;
}

export interface SalleEquipmentGroup {
  id: 'poulies' | 'libres' | 'bancs' | 'machines' | 'accessoires';
  label: string;
  options: SalleEquipmentOption[];
}

const SALLE_GROUP_DEFINITIONS: Array<{
  id: SalleEquipmentGroup['id'];
  label: string;
  items: Array<{ name: string; hint?: string }>;
}> = [
  {
    id: 'poulies',
    label: 'Poulies & Câbles',
    items: [
      { name: 'Poulie haute', hint: 'Tirage vertical, pushdown, face pull' },
      { name: 'Poulie basse', hint: 'Tirage assis, curl, kickback, pull-through' },
      { name: 'Poulie réglable (colonne)', hint: '1 câble ajustable (inclut haute & basse)' },
      { name: 'Vis-à-vis (double poulie)', hint: '2 câbles croisés (inclut poulie simple)' },
      { name: 'Corde (poulie)', hint: 'Pushdown corde, face pull, curl corde' },
      { name: 'Poignée en V / Triangle', hint: 'Tirage serré, extensions V-bar' },
      { name: 'Sangle de cheville', hint: 'Kickback, abduction/adduction poulie' },
    ],
  },
  {
    id: 'libres',
    label: 'Poids libres & Barres',
    items: [
      { name: 'Poids du corps (sol)', hint: 'Pompes, crunchs, fentes, squats, gainage' },
      { name: 'Haltères' },
      { name: 'Barre droite', hint: 'Barre droite ou olympique' },
      { name: 'Barre EZ' },
      { name: 'Kettlebell' },
      { name: 'Élastiques' },
      { name: 'Ceinture / Gilet lesté', hint: 'Tractions, dips et exercices lestés' },
    ],
  },
  {
    id: 'bancs',
    label: 'Bancs, Racks & Stations',
    items: [
      { name: 'Banc plat', hint: 'Développé couché, dips sur banc' },
      { name: 'Banc inclinable / déclinable', hint: 'Incliné, décliné (inclut banc plat)' },
      { name: 'Rack à squat / Cage', hint: 'Squat barre, rack pull' },
      { name: 'Barre de traction', hint: 'Tractions, chin-ups, relevés suspendus' },
      { name: 'Barres parallèles / Dips', hint: 'Dips, chaise romaine' },
      { name: 'Pupitre Larry Scott', hint: 'Curl au pupitre' },
      { name: 'Banc à lombaires / GHD', hint: 'Hyperextensions, lombaires' },
    ],
  },
  {
    id: 'machines',
    label: 'Machines guidées & Smith',
    items: [
      { name: 'Smith machine' },
      { name: 'Presse à cuisses / Hack squat' },
      { name: 'Machine Leg Extension' },
      { name: 'Machine Leg Curl' },
      { name: 'Machine Abducteurs / Adducteurs' },
      { name: 'Machine à mollets' },
      { name: 'Machine Pectoraux (Chest / Pec Deck)' },
      { name: 'Machine Dos (Tirage / Rowing)' },
      { name: 'Machine Épaules (Press / Élévations)' },
      { name: 'Machine Bras (Biceps / Triceps)' },
      { name: 'Machine Abdominaux' },
      { name: 'Machine Tractions / Dips assistés' },
    ],
  },
  {
    id: 'accessoires',
    label: 'Cardio & Accessoires',
    items: [
      { name: 'Machines Cardio (Tapis / Vélo / Elliptique)', hint: 'Inclut SkiErg & escalier' },
      { name: 'Swiss ball' },
      { name: 'Medecine ball' },
      { name: 'Roue abdominale' },
      { name: 'Bosu' },
      { name: 'Corde à sauter / ondulatoire' },
      { name: 'Rouleau de massage' },
      { name: 'Trap bar & Accessoires spéciaux', hint: 'Trap bar, masse, pneu' },
    ],
  },
];

function computeImportedExerciseRequirements(ex: ExerciceCatalogItem): string[][] {
  const eq = ex.materiel;
  const n = ex.nom.toLowerCase();
  const txt = `${ex.nom} ${(ex.instructionsFr ?? []).join(' ')}`.toLowerCase();
  const reqs: string[][] = [];

  if (eq === 'Poulie') {
    const isOneArm = /one arm|d'une main|d’une main|unilateral/.test(txt);
    const isDouble =
      (!isOneArm &&
        (/cross-over|crossover|crossovers|two arm|twin handle|cable lat pulldown full range|alternate lateral pulldown|alternate shoulder press|bench press|decline press|incline press|seated chest press|press on exercise ball|cable shoulder press|cable lateral raise|seated rear lateral raise|fly\b/.test(
          n,
        ) ||
          /deux poulies|deux câbles|chaque côté|de chaque côté|des deux côtés|chaque poulie|chaque main|aux poulies hautes|aux poulies basses|aux câbles|machine à câbles croisés|crossover/.test(
            txt,
          ))) ||
      /deux poulies|deux câbles|machine à câbles croisés/.test(txt);

    const isLowExplicit =
      /poulie basse|position basse|position la plus basse|réglage le plus bas|à chaque poulie basse|au réglage le plus bas/.test(
        txt,
      ) ||
      /low seated|floor seated|seated row|elevated seated row|wide-grip row|straight back seated row|straight back seated high row|pull through|cable deadlift|cable shrug|cable upright row|wrist curl|calf raise|hip extension|hip adduction|kickback|concentration curl|drag curl|standing inner curl|seated curl|cable curl|one arm curl|reverse one arm curl|hammer curl|preacher curl|squatting curl|rear drive|thibaudeau kayak|reverse crunch|side crunch|side bend|forward raise|front raise|front shoulder raise|one arm lateral|standing leg curl|inverse leg curl|standing reverse grip one arm overhead tricep|seated overhead curl|overhead curl on exercise ball|lying extension pullover|cable overhead triceps extension \(rope attachment\)|cable rope incline tricep extension/.test(
        n,
      );

    const isMidExplicit =
      /(fixe|attache|règle|machine à câble)[^.]*à hauteur de (la )?(poitrine|taille|épaule)/.test(
        txt,
      ) ||
      /poignées de câble à hauteur|barre droite fixée à hauteur de poitrine|corde à une machine à câble à hauteur de la poitrine|corde à une machine à câble à hauteur de la taille|barre en v à une machine à câble à hauteur de la poitrine|positionne-la à hauteur de taille|cable judo flip|cable twist|russian twists|seated twist|shoulder external rotation|shoulder internal rotation|one arm press on exercise ball|one arm incline press on exercise ball|decline one arm press|concentration extension \(on knee\)|one arm straight back high row|high row \(kneeling\)|upper row|standing twist row|palm rotational row|squat row|standing rear delt row|standing lift|alternate triceps extension|standing one arm triceps extension|one arm tricep pushdown|standing crunch \(with rope/.test(
        txt,
      );

    const isHighExplicit =
      /poulie haute|position haute|position la plus haute|réglage le plus haut|en position haute|au réglage le plus haut|barre de tirage soit à une hauteur au-dessus/.test(
        txt,
      ) ||
      /pulldown|pushdown|high pulley|overhead tricep|overhead triceps|face pull|kneeling crunch|standing crunch|seated crunch|overhead curl/.test(
        n,
      );

    if (isDouble) {
      reqs.push(['Vis-à-vis (double poulie)']);
    } else if (isLowExplicit) {
      reqs.push([
        'Poulie basse',
        'Poulie réglable (colonne)',
        'Vis-à-vis (double poulie)',
      ]);
    } else if (isMidExplicit) {
      reqs.push(['Poulie réglable (colonne)', 'Vis-à-vis (double poulie)']);
    } else if (isHighExplicit) {
      reqs.push([
        'Poulie haute',
        'Poulie réglable (colonne)',
        'Vis-à-vis (double poulie)',
      ]);
    } else {
      reqs.push(['Poulie réglable (colonne)', 'Vis-à-vis (double poulie)']);
    }

    if (/rope|corde/.test(txt)) reqs.push(['Corde (poulie)']);
    if (/v-bar|v bar|barre en v|poignée en v/.test(txt)) reqs.push(['Poignée en V / Triangle']);
    if (/sangle de cheville|ankle/.test(txt)) reqs.push(['Sangle de cheville']);
    if (/preacher|pupitre/.test(txt)) {
      reqs.push(['Pupitre Larry Scott']);
    } else if (/incline|decline|inclin|déclin/.test(n) && /bench|banc/.test(txt)) {
      reqs.push(['Banc inclinable / déclinable']);
    } else if (
      /bench|banc/.test(n) ||
      (/\bsur un banc\b/.test(txt) && !/banc ou une chaise|banc à biceps/.test(txt))
    ) {
      reqs.push(['Banc plat', 'Banc inclinable / déclinable']);
    }
    if (/stability ball|exercise ball/.test(n)) reqs.push(['Swiss ball']);
    if (/bosu/.test(n)) reqs.push(['Bosu']);
    return reqs;
  }

  if (eq === 'Poids du corps') {
    if (/machine à leg curl/.test(txt)) {
      reqs.push(['Machine Leg Curl']);
    } else if (/glute-ham raise|glute ham/.test(txt)) {
      reqs.push(['Banc à lombaires / GHD']);
    } else if (/les mains sur la roue|wheel run/.test(txt)) {
      reqs.push(['Roue abdominale']);
    } else if (
      /sangle de suspension|entraîneur en suspension|appareil de suspension|straddle maltese|paire d'anneaux/.test(
        txt,
      )
    ) {
      reqs.push(['Trap bar & Accessoires spéciaux']);
    } else if (/inverted row/.test(n)) {
      reqs.push(['Rack à squat / Cage', 'Smith machine', 'Barres parallèles / Dips']);
    } else if (
      /pull-up|pull up|chin-up|chin up|sternum chin|side-to-side chin|muscle up|muscle-up|hanging|front lever|back lever|barre de traction|barre fixe|suspendu à une barre|barre verticale/.test(
        txt,
      )
    ) {
      reqs.push(['Barre de traction']);
    } else if (
      /dip|parallel bars|barres parallèles|dip cage/.test(txt) &&
      !/bench dip|push up depth/.test(txt)
    ) {
      reqs.push(['Barres parallèles / Dips']);
    } else if (/hyperextension|banc à lombaires|back extension/.test(n)) {
      reqs.push(['Banc à lombaires / GHD']);
    } else if (
      (/incline|decline/.test(n) && /bench/.test(n)) ||
      /banc incliné|banc décliné/.test(txt)
    ) {
      reqs.push(['Banc inclinable / déclinable']);
    } else if (/bench|banc/.test(n) || /\bsur un banc plat\b/.test(txt)) {
      reqs.push(['Banc plat', 'Banc inclinable / déclinable']);
    } else {
      reqs.push(['Poids du corps (sol)']);
    }
    return reqs;
  }

  if (
    eq === 'Haltères' ||
    eq === 'Barre' ||
    eq === 'Barre EZ' ||
    eq === 'Barre olympique'
  ) {
    if (eq === 'Haltères') reqs.push(['Haltères']);
    else if (eq === 'Barre EZ') reqs.push(['Barre EZ']);
    else reqs.push(['Barre droite']);

    if (/preacher|pupitre/.test(txt)) {
      reqs.push(['Pupitre Larry Scott']);
    } else if (/incline|decline|inclin|déclin/.test(n) && /bench|banc/.test(txt)) {
      reqs.push(['Banc inclinable / déclinable']);
    } else if (
      (/bench|banc|support head|with support/.test(n) ||
        /\bsur un banc\b|\bcontre le banc\b|\bbanc plat\b/.test(txt)) &&
      !/deadlift|bent over barbell row|pendlay/.test(n)
    ) {
      reqs.push(['Banc plat', 'Banc inclinable / déclinable']);
    } else if (/step-up|step up|stepbox/.test(n)) {
      reqs.push([
        'Banc plat',
        'Banc inclinable / déclinable',
        'Trap bar & Accessoires spéciaux',
      ]);
    }

    if (/supported squat|landmine/.test(n)) {
      reqs.push(['Trap bar & Accessoires spéciaux']);
    }

    if (
      eq !== 'Haltères' &&
      ((/squat|rack pull|good morning|guillotine|pin presses/.test(n) &&
        !/split squat|hack squat|jefferson|jump squat/.test(n)) ||
        /rack de puissance/.test(txt))
    ) {
      reqs.push(['Rack à squat / Cage']);
    }
    if (/stability ball|exercise ball/.test(n)) reqs.push(['Swiss ball']);
    if (/bosu/.test(n)) reqs.push(['Bosu']);
    return reqs;
  }

  if (eq === 'Lesté') {
    if (/haltère/.test(txt)) {
      reqs.push(['Haltères']);
    } else {
      reqs.push(['Ceinture / Gilet lesté']);
    }
    if (/pull-up|pull up|chin-up|chin up|muscle up|hanging/.test(txt)) {
      reqs.push(['Barre de traction']);
    } else if (/dip|parallel bars/.test(txt) && !/bench dip/.test(n)) {
      reqs.push(['Barres parallèles / Dips']);
    } else if (/decline/.test(n)) {
      reqs.push(['Banc inclinable / déclinable']);
    } else if (/bench/.test(n)) {
      reqs.push(['Banc plat', 'Banc inclinable / déclinable']);
    }
    if (/stability ball/.test(n)) reqs.push(['Swiss ball']);
    return reqs;
  }

  if (eq === 'Smith machine') return [['Smith machine']];
  if (eq === 'Presse / Traîneau') return [['Presse à cuisses / Hack squat']];
  if (eq === 'Machine assistée') {
    return /stretch/.test(n)
      ? [['Poids du corps (sol)']]
      : [['Machine Tractions / Dips assistés']];
  }

  if (eq === 'Machine guidée') {
    if (/on leg press machine/.test(n) && /calf/.test(n)) {
      return [['Machine à mollets', 'Presse à cuisses / Hack squat']];
    }
    if (/leg press|hack squat|lying squat/.test(n)) {
      return [['Presse à cuisses / Hack squat']];
    }
    if (/leg extension/.test(n)) return [['Machine Leg Extension']];
    if (/leg curl/.test(n)) return [['Machine Leg Curl']];
    if (/hip abduction|hip adduction|hip extension/.test(n)) {
      return [['Machine Abducteurs / Adducteurs']];
    }
    if (/calf|toe raise/.test(n)) return [['Machine à mollets']];
    if (/chest press|seated fly|inner chest/.test(n)) {
      return [['Machine Pectoraux (Chest / Pec Deck)']];
    }
    if (/overhand triceps dip|seated dip/.test(n)) {
      return [['Machine Bras (Biceps / Triceps)', 'Machine Tractions / Dips assistés']];
    }
    if (/assisted.*pull-up|assisted.*chin-up|assisted.*dip/.test(n)) {
      return [['Machine Tractions / Dips assistés']];
    }
    if (/back extension|reverse hyperextension/.test(n)) {
      return [['Banc à lombaires / GHD']];
    }
    if (/pulldown|high row|seated row|bent-over row|t bar|t-bar|vertical row|unilateral row|pullover|deadlift|good morning/.test(n)) {
      return [['Machine Dos (Tirage / Rowing)']];
    }
    if (/shoulder press|military press|lateral raise|reverse fly|shrug/.test(n)) {
      return [['Machine Épaules (Press / Élévations)']];
    }
    if (/bicep curl|preacher curl|triceps extension|gripper/.test(n)) {
      return [['Machine Bras (Biceps / Triceps)']];
    }
    if (/crunch|twist/.test(n)) return [['Machine Abdominaux']];
    if (/treadmill|bike|cross trainer/.test(n)) {
      return [['Machines Cardio (Tapis / Vélo / Elliptique)']];
    }
    return [['Machine Dos (Tirage / Rowing)']];
  }

  if (eq === 'Kettlebell') return [['Kettlebell']];
  if (eq === 'Élastique') {
    if (/step-up|step up/.test(n)) {
      return [
        ['Élastiques'],
        ['Banc plat', 'Banc inclinable / déclinable', 'Trap bar & Accessoires spéciaux'],
      ];
    }
    return [['Élastiques']];
  }
  if (eq === 'Swiss ball') return [['Swiss ball']];
  if (eq === 'Medecine ball') return [['Medecine ball']];
  if (eq === 'Roue abdominale') return [['Roue abdominale']];
  if (eq === 'Bosu') return [['Bosu']];
  if (eq === 'Corde') return [['Corde à sauter / ondulatoire']];
  if (eq === 'Rouleau') return [['Rouleau de massage']];
  if (
    [
      'Ergomètre bras',
      'SkiErg',
      'Vélo stationnaire',
      'Vélo elliptique',
      'Escalier / Stepmill',
    ].includes(eq)
  ) {
    return [['Machines Cardio (Tapis / Vélo / Elliptique)']];
  }
  if (['Trap bar', 'Masse', 'Pneu'].includes(eq)) {
    return [['Trap bar & Accessoires spéciaux']];
  }

  return [['Poids du corps (sol)']];
}

const EXERCISE_REQUIREMENTS_CACHE = new Map<number, string[][]>(
  EXERCICES_CATALOG.map((ex) => [ex.id, computeImportedExerciseRequirements(ex)]),
);

const LEGACY_EQUIPMENT_EXPANSION: Record<string, string[]> = {
  Poulie: [
    'Poulie haute',
    'Poulie basse',
    'Poulie réglable (colonne)',
    'Vis-à-vis (double poulie)',
    'Corde (poulie)',
    'Poignée en V / Triangle',
    'Sangle de cheville',
  ],
  'Poids du corps': [
    'Poids du corps (sol)',
    'Barre de traction',
    'Barres parallèles / Dips',
  ],
  Barre: ['Barre droite', 'Rack à squat / Cage'],
  'Barre olympique': ['Barre droite', 'Rack à squat / Cage'],
  'Machine guidée': [
    'Presse à cuisses / Hack squat',
    'Machine Leg Extension',
    'Machine Leg Curl',
    'Machine Abducteurs / Adducteurs',
    'Machine à mollets',
    'Machine Pectoraux (Chest / Pec Deck)',
    'Machine Dos (Tirage / Rowing)',
    'Machine Épaules (Press / Élévations)',
    'Machine Bras (Biceps / Triceps)',
    'Machine Abdominaux',
    'Machine Tractions / Dips assistés',
    'Banc à lombaires / GHD',
  ],
  'Machine assistée': ['Machine Tractions / Dips assistés'],
  'Presse / Traîneau': ['Presse à cuisses / Hack squat'],
  Élastique: ['Élastiques'],
  Lesté: ['Ceinture / Gilet lesté'],
  Corde: ['Corde à sauter / ondulatoire'],
  Rouleau: ['Rouleau de massage'],
  'Trap bar': ['Trap bar & Accessoires spéciaux'],
  Masse: ['Trap bar & Accessoires spéciaux'],
  Pneu: ['Trap bar & Accessoires spéciaux'],
};

function expandSalleEquipments(materiels: ReadonlySet<string> | string[]): Set<string> {
  const expanded = new Set<string>();
  for (const item of materiels) {
    expanded.add(item);
    const legacy = LEGACY_EQUIPMENT_EXPANSION[item];
    if (legacy) {
      for (const mapped of legacy) expanded.add(mapped);
    }
  }
  return expanded;
}

export function canPerformExerciseInSalle(
  ex: ExerciceCatalogItem,
  materiels: ReadonlySet<string> | string[],
): boolean {
  const allowed = expandSalleEquipments(materiels);
  const clauses = EXERCISE_REQUIREMENTS_CACHE.get(ex.id) ?? [];
  if (clauses.length === 0) return true;
  return clauses.every((clause) => clause.some((option) => allowed.has(option)));
}

export function getExerciseEquipmentRequirements(exerciceId: number): string[][] {
  return EXERCISE_REQUIREMENTS_CACHE.get(exerciceId) ?? [];
}

export const SALLE_EQUIPMENT_GROUPS: SalleEquipmentGroup[] = (() => {
  const counts = new Map<string, number>();
  for (const ex of EXERCICES_CATALOG) {
    const clauses = EXERCISE_REQUIREMENTS_CACHE.get(ex.id) ?? [];
    const mentioned = new Set<string>();
    for (const clause of clauses) {
      for (const opt of clause) mentioned.add(opt);
    }
    for (const opt of mentioned) {
      counts.set(opt, (counts.get(opt) ?? 0) + 1);
    }
  }
  return SALLE_GROUP_DEFINITIONS.map((group) => ({
    id: group.id,
    label: group.label,
    options: group.items.map((item) => ({
      name: item.name,
      hint: item.hint,
      count: counts.get(item.name) ?? 0,
    })),
  }));
})();

export const SALLE_ALL_EQUIPMENT_NAMES: string[] = SALLE_EQUIPMENT_GROUPS.flatMap((g) =>
  g.options.map((o) => o.name),
);

const SALLE_VALID_NAME_SET = new Set(SALLE_ALL_EQUIPMENT_NAMES);

export function normalizeSalleMateriels(materiels: string[]): string[] {
  const expanded = expandSalleEquipments(materiels);
  return SALLE_ALL_EQUIPMENT_NAMES.filter((name) => expanded.has(name) && SALLE_VALID_NAME_SET.has(name));
}

export function getSalleEffectiveMateriels(salle: {
  materiels: string[];
  materielsPersonnalises?: Array<{ categorieReference: string }>;
}): string[] {
  const combined = [
    ...salle.materiels,
    ...(salle.materielsPersonnalises ?? []).map((c) => c.categorieReference),
  ];
  return combined.filter(Boolean);
}

export interface EquipmentPreferenceOption {
  id: EquipmentPreferenceCategory;
  label: string;
  hint: string;
}

export const EQUIPMENT_PREFERENCE_OPTIONS: EquipmentPreferenceOption[] = [
  {
    id: 'poids_du_corps',
    label: 'Poids du corps',
    hint: 'Pompes, tractions, dips, gainage',
  },
  {
    id: 'halteres',
    label: 'Haltères',
    hint: 'Développés, rowing, curls, fentes',
  },
  {
    id: 'poulies',
    label: 'Poulies & câbles',
    hint: 'Tirages, pushdown, extensions',
  },
  {
    id: 'barres',
    label: 'Barres libres',
    hint: 'Squat, couché, soulevé de terre, barre EZ',
  },
  {
    id: 'machines',
    label: 'Machines guidées',
    hint: 'Presse, leg curl, Smith machine',
  },
  {
    id: 'kettlebell_elastiques',
    label: 'Kettlebell & élastiques',
    hint: 'Swings, bandes élastiques, Swiss ball',
  },
];

export function getExercisePreferenceCategory(
  ex: Pick<ExerciceCatalogItem, 'materiel'>,
): EquipmentPreferenceCategory {
  const eq = ex.materiel;
  if (eq === 'Haltères') return 'halteres';
  if (eq === 'Poulie') return 'poulies';
  if (eq === 'Barre' || eq === 'Barre EZ' || eq === 'Barre olympique' || eq === 'Trap bar') {
    return 'barres';
  }
  if (
    eq === 'Machine guidée' ||
    eq === 'Machine assistée' ||
    eq === 'Smith machine' ||
    eq === 'Presse / Traîneau'
  ) {
    return 'machines';
  }
  if (
    eq === 'Kettlebell' ||
    eq === 'Élastique' ||
    eq === 'Swiss ball' ||
    eq === 'Medecine ball' ||
    eq === 'Bosu' ||
    eq === 'Roue abdominale'
  ) {
    return 'kettlebell_elastiques';
  }
  return 'poids_du_corps';
}

const NON_STANDARD_EXERCISE_REGEX =
  /\b(v\.\s*[234]|supported squat|stepbox|support head|step-up lunge|step up lunge|step-up split squat|step up split squat|step up single leg balance|bowling|stork stance|arm blaster|on stability ball|on exercise ball|bosu|potty squat|groin crunch|waiter|waiting|prisoner|swimmer|bear crawl|alligator|windshield|judo flip|kayak|jackknife|side-to-side|around the world|swing 360|stalder|maltese|skin the cat|self assisted|inverse leg curl|plyo|depth jump|leg raised|towel|reverse bench|side plank with|behind neck|behind head|guillotine|korean dips?|back lever|front lever|planche|muscle[- ]?up|(?:one|single) (?:arm|hand) (?:pull[- ]?up|chin[- ]?up|push[- ]?up|dip)|archer (?:pull[- ]?up|push[- ]?up)|shoulder tap|chest tap|against wall|handstand|elevator|sissy squat|jefferson|thruster|clean and jerk|snatch|bicep curl lunge|squatting.*curl|inside leg kick|outside leg kick)\b|barbell squat \(on knees\)|kneeling jump squat|push-up \(wall\)|march sit \(wall\)|\((?:male|female)\)/i;

export function isNonStandardCatalogExercise(
  ex: Pick<ExerciceCatalogItem, 'nom' | 'materiel'>,
): boolean {
  if (ex.materiel === 'Bosu' || ex.materiel === 'Swiss ball') return true;
  return NON_STANDARD_EXERCISE_REGEX.test(ex.nom);
}


