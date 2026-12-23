import type {
  EquipmentPreferenceCategory,
  FitnessGoal,
  FitnessLevel,
  OrganisationPreference,
  PhysicalLimitation,
  ProgrammeStrategie,
  SalleType,
  WeekdayCode,
} from '../types/workout';
import type { AppLanguage } from './types';

export const MUSCLE_LABELS_EN: Record<string, string> = {
  Abdominaux: 'Abs',
  Abducteurs: 'Abductors',
  Abducteur: 'Abductors',
  Adducteurs: 'Adductors',
  'Avant-bras': 'Forearms',
  Biceps: 'Biceps',
  Bras: 'Arms',
  Cardio: 'Cardio',
  Cou: 'Neck',
  'Cuisses & Fessiers': 'Legs & Glutes',
  Deltoïdes: 'Deltoids',
  Dos: 'Back',
  Dorsaux: 'Lats',
  'Grand dorsal': 'Latissimus Dorsi',
  'Grand dentelé': 'Serratus Anterior',
  Fessiers: 'Glutes',
  'Ischio-jambiers': 'Hamstrings',
  Lombaires: 'Lower Back',
  Mollets: 'Calves',
  Pectoraux: 'Chest',
  Quadriceps: 'Quadriceps',
  Rhomboïdes: 'Rhomboids',
  'Trapèzes': 'Traps',
  'Trapèze supérieur': 'Upper Traps',
  Triceps: 'Triceps',
  Épaules: 'Shoulders',
  Epaules: 'Shoulders',
};

export const CATEGORY_LABELS_EN: Record<string, string> = {
  Toutes: 'All',
  Tous: 'All',
  Abdominaux: 'Abs',
  'Avant-bras': 'Forearms',
  Bras: 'Arms',
  Cardio: 'Cardio',
  Cou: 'Neck',
  'Cuisses & Fessiers': 'Legs & Glutes',
  Dos: 'Back',
  Mollets: 'Calves',
  Pectoraux: 'Chest',
  Épaules: 'Shoulders',
};

export const EQUIPMENT_LABELS_EN: Record<string, string> = {
  // Canonical catalog equipment (27)
  Barre: 'Barbell',
  'Barre EZ': 'EZ Barbell',
  'Barre olympique': 'Olympic Barbell',
  Bosu: 'BOSU Ball',
  Corde: 'Rope',
  'Ergomètre bras': 'Upper Body Ergometer',
  'Escalier / Stepmill': 'Stair Climber / Stepmill',
  'Haltères': 'Dumbbells',
  Kettlebell: 'Kettlebell',
  'Lesté': 'Weighted',
  'Machine assistée': 'Assisted Machine',
  'Machine guidée': 'Machine',
  Masse: 'Sledgehammer',
  'Medecine ball': 'Medicine Ball',
  Pneu: 'Tire',
  'Poids du corps': 'Bodyweight',
  Poulie: 'Cable Machine',
  'Presse / Traîneau': 'Sled / Press',
  'Roue abdominale': 'Ab Wheel',
  Rouleau: 'Foam Roller',
  SkiErg: 'SkiErg',
  'Smith machine': 'Smith Machine',
  'Swiss ball': 'Stability Ball',
  'Trap bar': 'Trap Bar',
  'Vélo elliptique': 'Elliptical',
  'Vélo stationnaire': 'Stationary Bike',
  'Élastique': 'Resistance Band',
  // Gym equipment groups & items (41)
  'Poulies & Câbles': 'Cables & Pulleys',
  'Poids libres & Barres': 'Free Weights & Barbells',
  'Bancs, Racks & Stations': 'Benches, Racks & Stations',
  'Machines guidées & Smith': 'Machines & Smith',
  'Cardio & Accessoires': 'Cardio & Accessories',
  'Poulie haute': 'Lat Pulldown / High Pulley',
  'Poulie basse': 'Low Pulley',
  'Poulie réglable (colonne)': 'Adjustable Cable Column',
  'Vis-à-vis (double poulie)': 'Cable Crossover (Dual)',
  'Corde (poulie)': 'Rope Attachment',
  'Poignée en V / Triangle': 'V-Bar / Triangle Handle',
  'Sangle de cheville': 'Ankle Strap',
  'Poids du corps (sol)': 'Bodyweight (Floor)',
  'Barre droite': 'Straight Barbell',
  'Élastiques': 'Resistance Bands',
  'Ceinture / Gilet lesté': 'Weight Belt / Vest',
  'Banc plat': 'Flat Bench',
  'Banc inclinable / déclinable': 'Adjustable Bench (Incline/Decline)',
  'Rack à squat / Cage': 'Squat Rack / Power Cage',
  'Barre de traction': 'Pull-up Bar',
  'Barres parallèles / Dips': 'Parallel Bars / Dip Station',
  'Pupitre Larry Scott': 'Preacher Curl Bench',
  'Banc à lombaires / GHD': 'Back Extension Bench / GHD',
  'Presse à cuisses / Hack squat': 'Leg Press / Hack Squat',
  'Machine Leg Extension': 'Leg Extension Machine',
  'Machine Leg Curl': 'Leg Curl Machine',
  'Machine Abducteurs / Adducteurs': 'Abductor / Adductor Machine',
  'Machine à mollets': 'Calf Raise Machine',
  'Machine Pectoraux (Chest / Pec Deck)': 'Chest Machine (Press / Pec Deck)',
  'Machine Dos (Tirage / Rowing)': 'Back Machine (Pulldown / Row)',
  'Machine Épaules (Press / Élévations)': 'Shoulder Machine (Press / Raise)',
  'Machine Bras (Biceps / Triceps)': 'Arm Machine (Biceps / Triceps)',
  'Machine Abdominaux': 'Ab Machine',
  'Machine Tractions / Dips assistés': 'Assisted Pull-up / Dip Machine',
  'Machines Cardio (Tapis / Vélo / Elliptique)': 'Cardio Machines (Treadmill / Bike / Elliptical)',
  'Corde à sauter / ondulatoire': 'Jump Rope / Battle Ropes',
  'Rouleau de massage': 'Foam Roller',
  'Trap bar & Accessoires spéciaux': 'Trap Bar & Specialty Equipment',
  // Common hints in SallesModal
  'Tirage vertical, pushdown, face pull': 'Lat pulldown, pushdown, face pull',
  'Tirage assis, curl, kickback, pull-through': 'Seated row, curl, kickback, pull-through',
  '1 câble ajustable (inclut haute & basse)': '1 adjustable cable (includes high & low)',
  '2 câbles croisés (inclut poulie simple)': '2 dual cables (includes single cable)',
  'Pushdown corde, face pull, curl corde': 'Rope pushdown, face pull, rope curl',
  'Tirage serré, extensions V-bar': 'Close-grip row, V-bar pushdowns',
  'Kickback, abduction/adduction poulie': 'Cable kickback, hip abduction/adduction',
  'Pompes, crunchs, fentes, squats, gainage': 'Push-ups, crunches, lunges, squats, planks',
  'Barre droite ou olympique': 'Straight or Olympic barbell',
  'Tractions, dips et exercices lestés': 'Weighted pull-ups, dips, and movements',
  'Développé couché, dips sur banc': 'Bench press, bench dips',
  'Incliné, décliné (inclut banc plat)': 'Incline, decline (includes flat bench)',
  'Squat barre, rack pull': 'Barbell squat, rack pull',
  'Tractions, chin-ups, relevés suspendus': 'Pull-ups, chin-ups, hanging leg raises',
  'Dips, chaise romaine': 'Dips, captain’s chair',
  'Curl au pupitre': 'Preacher curls',
  'Hyperextensions, lombaires': 'Hyperextensions, lower back work',
  'Inclut SkiErg & escalier': 'Includes SkiErg & stair climber',
  // Equipment preference categories
  'Poulies & câbles': 'Cables & pulleys',
  'Barres libres': 'Free barbells',
  'Machines guidées': 'Machines',
  'Kettlebell & élastiques': 'Kettlebell & bands',
  'Tout matériel': 'All equipment',
  'Tout le catalogue': 'Full catalog',
};

export const WEEKDAY_SHORT_EN: Record<WeekdayCode, string> = {
  Lun: 'Mon',
  Mar: 'Tue',
  Mer: 'Wed',
  Jeu: 'Thu',
  Ven: 'Fri',
  Sam: 'Sat',
  Dim: 'Sun',
};

export const WEEKDAY_FULL_FR: Record<WeekdayCode, string> = {
  Lun: 'Lundi',
  Mar: 'Mardi',
  Mer: 'Mercredi',
  Jeu: 'Jeudi',
  Ven: 'Vendredi',
  Sam: 'Samedi',
  Dim: 'Dimanche',
};

export const WEEKDAY_FULL_EN: Record<WeekdayCode, string> = {
  Lun: 'Monday',
  Mar: 'Tuesday',
  Mer: 'Wednesday',
  Jeu: 'Thursday',
  Ven: 'Friday',
  Sam: 'Saturday',
  Dim: 'Sunday',
};

export const GOAL_LABELS: Record<AppLanguage, Record<FitnessGoal, string>> = {
  fr: {
    prise_masse: 'Prise de masse',
    force: 'Force maximale',
    perte_graisse: 'Perte de graisse',
    remise_en_forme: 'Remise en forme',
    endurance: 'Endurance musculaire',
  },
  en: {
    prise_masse: 'Muscle Growth',
    force: 'Max Strength',
    perte_graisse: 'Fat Loss',
    remise_en_forme: 'General Fitness',
    endurance: 'Muscular Endurance',
  },
};

export const GOAL_FULL_LABELS: Record<AppLanguage, Record<FitnessGoal, string>> = {
  fr: {
    prise_masse: 'Prise de masse musculaire',
    force: 'Développement de la force',
    perte_graisse: 'Perte de graisse',
    remise_en_forme: 'Remise en forme',
    endurance: 'Endurance musculaire',
  },
  en: {
    prise_masse: 'Muscle Growth (Hypertrophy)',
    force: 'Strength Development',
    perte_graisse: 'Fat Loss',
    remise_en_forme: 'General Fitness',
    endurance: 'Muscular Endurance',
  },
};

export const GOAL_HINTS: Record<AppLanguage, Record<FitnessGoal, string>> = {
  fr: {
    prise_masse: 'Hypertrophie 6–10 reps (composés) · 10–14 (isolations)',
    force: 'Charges lourdes 3–6 reps (composés) · 6–10 (isolations), repos longs',
    perte_graisse: 'Densité 10–15 reps, repos courts',
    remise_en_forme: 'Équilibre global 10–14 reps, progression douce',
    endurance: 'Séries longues 15–20 reps, repos courts',
  },
  en: {
    prise_masse: 'Hypertrophy 6–10 reps (compounds) · 10–14 (isolations)',
    force: 'Heavy loads 3–6 reps (compounds) · 6–10 (isolations), long rest',
    perte_graisse: 'High density 10–15 reps, short rest',
    remise_en_forme: 'Balanced 10–14 reps, steady progression',
    endurance: 'High reps 15–20 reps, short rest',
  },
};

export const LEVEL_LABELS: Record<AppLanguage, Record<FitnessLevel, string>> = {
  fr: {
    debutant: 'Débutant',
    intermediaire: 'Intermédiaire',
    avance: 'Avancé',
  },
  en: {
    debutant: 'Beginner',
    intermediaire: 'Intermediate',
    avance: 'Advanced',
  },
};

export const LEVEL_DESCS: Record<AppLanguage, Record<FitnessLevel, string>> = {
  fr: {
    debutant: 'Apprentissage des mouvements et base solide',
    intermediaire: 'Bonne maîtrise technique et progression structurée',
    avance: 'Volume plus élevé et gestion fine de la fatigue',
  },
  en: {
    debutant: 'Learning movement patterns and building a solid base',
    intermediaire: 'Strong technique and structured progression',
    avance: 'Higher volume and precise fatigue management',
  },
};

export const LIMITATION_LABELS: Record<AppLanguage, Record<PhysicalLimitation, string>> = {
  fr: {
    epaules: 'Épaules sensibles',
    bas_du_dos: 'Bas du dos',
    genoux: 'Genoux sensibles',
    poignets_coudes: 'Poignets / Coudes',
    cervicales: 'Cervicales / Cou',
  },
  en: {
    epaules: 'Sensitive shoulders',
    bas_du_dos: 'Lower back',
    genoux: 'Sensitive knees',
    poignets_coudes: 'Wrists / Elbows',
    cervicales: 'Neck / Cervical spine',
  },
};

export const LIMITATION_HINTS: Record<AppLanguage, Record<PhysicalLimitation, string>> = {
  fr: {
    epaules: 'Limite les développés nuque et élévations lourdes',
    bas_du_dos: 'Évite les soulevés axiaux lourds non guidés',
    genoux: 'Évite sauts et flexions profondes explosives',
    poignets_coudes: 'Préfère haltères/poulies neutres à la barre droite',
    cervicales: 'Évite shrugs lourds, ponts de cou et barre nuque',
  },
  en: {
    epaules: 'Limits behind-the-neck presses and heavy raises',
    bas_du_dos: 'Avoids heavy unsupported axial loading',
    genoux: 'Avoids jumps and explosive deep knee flexion',
    poignets_coudes: 'Prefers neutral-grip dumbbells/cables over straight bar',
    cervicales: 'Avoids heavy shrugs, neck bridges, and behind-the-neck bars',
  },
};

export const ORGANISATION_LABELS: Record<AppLanguage, Record<OrganisationPreference, string>> = {
  fr: {
    equilibre: 'Équilibrée',
    rapide: 'Efficace / Peu de transitions',
    intensif: 'Axée intensité',
  },
  en: {
    equilibre: 'Balanced',
    rapide: 'Efficient / Few transitions',
    intensif: 'Intensity-focused',
  },
};

export const ORGANISATION_HINTS: Record<AppLanguage, Record<OrganisationPreference, string>> = {
  fr: {
    equilibre: 'Ordre classique composés puis isolation',
    rapide: 'Regroupe le matériel similaire',
    intensif: 'Repos optimisés et densité de travail',
  },
  en: {
    equilibre: 'Classic order: compounds then isolation',
    rapide: 'Groups similar equipment stations',
    intensif: 'Optimized rest and training density',
  },
};

export const EQUIPMENT_PREF_LABELS: Record<AppLanguage, Record<EquipmentPreferenceCategory, string>> = {
  fr: {
    poids_du_corps: 'Poids du corps',
    halteres: 'Haltères',
    poulies: 'Poulies & câbles',
    barres: 'Barres libres',
    machines: 'Machines guidées',
    kettlebell_elastiques: 'Kettlebell & élastiques',
  },
  en: {
    poids_du_corps: 'Bodyweight',
    halteres: 'Dumbbells',
    poulies: 'Cables & pulleys',
    barres: 'Free barbells',
    machines: 'Machines',
    kettlebell_elastiques: 'Kettlebell & bands',
  },
};

export const STRATEGY_LABELS: Record<AppLanguage, Record<ProgrammeStrategie, string>> = {
  fr: {
    equilibre: 'Équilibré',
    optimise: 'Optimisé',
    objectif: 'Orienté objectif',
    manuel: 'Manuel',
  },
  en: {
    equilibre: 'Balanced',
    optimise: 'Optimized',
    objectif: 'Goal-focused',
    manuel: 'Manual',
  },
};

export const SALLE_TYPE_LABELS: Record<AppLanguage, Record<SalleType, string>> = {
  fr: {
    commerciale: 'Salle commerciale',
    home_gym: 'Home gym',
    modulable: 'Modulable',
  },
  en: {
    commerciale: 'Commercial gym',
    home_gym: 'Home gym',
    modulable: 'Flexible setup',
  },
};

export const TRANSITION_CATEGORY_LABELS: Record<AppLanguage, Record<string, string>> = {
  fr: {
    poulies: 'Poulies & câbles',
    barres: 'Barres & disques',
    halteres: 'Haltères',
    machines: 'Machines guidées',
    elastiques: 'Élastiques',
    corps: 'Poids du corps / sol',
  },
  en: {
    poulies: 'Cables & pulleys',
    barres: 'Barbells & plates',
    halteres: 'Dumbbells',
    machines: 'Machines',
    elastiques: 'Resistance bands',
    corps: 'Bodyweight / floor',
  },
};

export function getLocalizedMuscle(muscle: string, lang: AppLanguage): string {
  if (lang === 'fr') return muscle;
  return MUSCLE_LABELS_EN[muscle] ?? muscle;
}

export function getLocalizedCategory(category: string, lang: AppLanguage): string {
  if (lang === 'fr') return category;
  return CATEGORY_LABELS_EN[category] ?? category;
}

export function getLocalizedEquipment(equipment: string, lang: AppLanguage): string {
  if (lang === 'fr') return equipment;
  return EQUIPMENT_LABELS_EN[equipment] ?? equipment;
}

export function getLocalizedEquipmentHint(hint: string | undefined, lang: AppLanguage): string | undefined {
  if (!hint || lang === 'fr') return hint;
  return EQUIPMENT_LABELS_EN[hint] ?? hint;
}

export function getLocalizedWeekday(day: WeekdayCode, lang: AppLanguage, full = false): string {
  if (full) {
    return lang === 'fr' ? WEEKDAY_FULL_FR[day] ?? day : WEEKDAY_FULL_EN[day] ?? day;
  }
  return lang === 'fr' ? day : WEEKDAY_SHORT_EN[day] ?? day;
}

export function getLocalizedRole(role: 'principal' | 'secondaire', lang: AppLanguage): string {
  if (lang === 'en') {
    return role === 'principal' ? 'Primary' : 'Secondary';
  }
  return role === 'principal' ? 'Principal' : 'Secondaire';
}
