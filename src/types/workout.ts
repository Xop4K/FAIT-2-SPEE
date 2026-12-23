export type MuscleRole = 'principal' | 'secondaire';

export interface ExerciceMuscle {
  muscle: string;
  role: MuscleRole;
}

export interface ExerciceCatalogItem {
  id: number;
  nom: string;
  materiel: string;
  categorie?: string;
  illustration: string;
  fallbackIllustration?: string;
  illustrationFallbacks?: string[];
  previewImage?: string;
  fallbackPreviewImage?: string;
  previewFallbacks?: string[];
  muscles: ExerciceMuscle[];
  instructionsFr?: string[];
}

export interface ProgrammeExercice {
  exerciceId: number;
  ordre: number;
  nombreSeries: number;
  repetitionsMin: number;
  repetitionsMax: number;
  chargeCibleKg?: number;
}

export type TransitionCategory =
  | 'poulies'
  | 'barres'
  | 'halteres'
  | 'machines'
  | 'elastiques'
  | 'corps';

export interface TransitionSettings {
  pouliesSec: number;
  barresSec: number;
  halteresSec: number;
  machinesSec: number;
  elastiquesSec?: number;
  corpsSec: number;
  memeMaterielPourcent: number;
  changementExerciceSec?: number;
  deplacementSec?: number;
  demontagePourcent?: number;
  executionSerieSec?: number;
}

export interface CustomEquipment {
  id: number;
  nom: string;
  categorieReference: string;
  tempsInstallationSec: number;
}

export type SalleType = 'commerciale' | 'home_gym' | 'modulable';

export interface Salle {
  id: number;
  nom: string;
  materiels: string[];
  materielsPersonnalises?: CustomEquipment[];
  tempsTransition?: TransitionSettings;
  typeSalle?: SalleType;
}

export type ProgrammeStrategie = 'equilibre' | 'optimise' | 'objectif' | 'manuel';

export type WeekdayCode = 'Lun' | 'Mar' | 'Mer' | 'Jeu' | 'Ven' | 'Sam' | 'Dim';

export interface Programme {
  id: number;
  nom: string;
  actif: boolean;
  salleId?: number | null;
  strategie?: ProgrammeStrategie;
  joursPlanifies?: WeekdayCode[];
  rationale?: string;
  planGroupId?: string;
  exercices: ProgrammeExercice[];
}

export type SerieStatut = 'en_attente' | 'validee' | 'non_effectuee';

export interface SerieRecord {
  id: number;
  numero: number;
  charge: number | null;
  repetitions: number | null;
  statut: SerieStatut;
}

export type SeanceExerciceStatut = 'en_attente' | 'en_cours' | 'termine' | 'non_effectue';

export interface SeanceExercice {
  id: number;
  exerciceId: number;
  nom: string;
  materiel: string;
  ordre: number;
  nombreSeries: number;
  repetitionsMin: number;
  repetitionsMax: number;
  statut: SeanceExerciceStatut;
  muscles: ExerciceMuscle[];
  series: SerieRecord[];
}

export type SeanceStatut = 'prevue' | 'en_cours' | 'terminee' | 'manquee';

export interface SeanceAdaptation {
  tempsDisponibleMin: number;
  dureeEstimeeInitialeMin: number;
  dureeEstimeeAdapteeMin: number;
  dureeMaterielMin?: number;
  dureeReposSec: number;
  dureeReposInitialeSec: number;
  exercicesInitiauxCount: number;
  seriesInitialesCount: number;
  exercicesSupprimes: string[];
  seriesReduites: Array<{
    nom: string;
    avant: number;
    apres: number;
  }>;
  musclesConserves: string[];
}

export interface Seance {
  id: number;
  programmeId: number;
  nomProgramme: string;
  date: string; // YYYY-MM-DD or ISO timestamp
  statut: SeanceStatut;
  abandonnee: boolean;
  exercices: SeanceExercice[];
  startedAtMs?: number;
  restEndTimeMs?: number;
  dureeSecondes?: number;
  dureeEstimeeInitialeMin?: number;
  rpeGlobal?: number; // 1-10
  fatigueRessentie?: number; // 1-5
  commentairePostSeance?: string;
  adaptation?: SeanceAdaptation;
  dateInitialePrevue?: string; // YYYY-MM-DD original scheduled date preserved on catch-up/move
  estRattrapage?: boolean; // true when a missed session was rescheduled for catch-up
  estDeplacee?: boolean; // true when a single future session was explicitly moved for recovery
  rattrapageLe?: string; // ISO timestamp when rescheduled/moved
}

export type FitnessLevel = 'debutant' | 'intermediaire' | 'avance';

export type FitnessGoal =
  | 'prise_masse'
  | 'force'
  | 'perte_graisse'
  | 'remise_en_forme'
  | 'endurance';

export type PhysicalLimitation =
  | 'epaules'
  | 'bas_du_dos'
  | 'genoux'
  | 'poignets_coudes'
  | 'cervicales';

export type OrganisationPreference = 'equilibre' | 'rapide' | 'intensif';

export type EquipmentPreferenceCategory =
  | 'poids_du_corps'
  | 'halteres'
  | 'poulies'
  | 'barres'
  | 'machines'
  | 'kettlebell_elastiques';

export interface UserProfile {
  age: number | null;
  tailleCm: number | null;
  poidsKg: number | null;
  niveau: FitnessLevel;
  ancienneteMois: number;
  objectifs: FitnessGoal[];
  objectifPrincipal: FitnessGoal;
  prioritesMusculaires: string[];
  seancesParSemaine: number;
  joursDisponibles: WeekdayCode[];
  dureeMaxSeanceMin: number;
  sallePrefereeId: number | null;
  materielsPreferes?: EquipmentPreferenceCategory[];
  materielsEvites?: EquipmentPreferenceCategory[];
  exercicesFavorisIds: number[];
  exercicesEvitesIds: number[];
  limitations: PhysicalLimitation[];
  validatedCautionExerciseIds?: number[];
  organisationPreferee: OrganisationPreference;
  questionnaireComplete: boolean;
  questionnaireIgnore?: boolean;
  updatedAt?: string;
}

export interface DurationLearningComponents {
  pouliesSecDelta: number;
  barresSecDelta: number;
  halteresSecDelta: number;
  machinesSecDelta: number;
  elastiquesSecDelta?: number;
  corpsSecDelta: number;
  transitionDeltaSec: number;
  executionFacteur: number;
}

export interface DurationLearningSample {
  date: string;
  estimeMin: number;
  reelMin: number;
  estimeTravailMin?: number;
  estimeReposMin?: number;
  estimeMaterielMin?: number;
}

export interface DurationLearningState {
  facteurRythme: number; // indicateur informatif global (jamais appliqué sur les temps de repos prescrits)
  nbSeancesApprises: number;
  derniersEcarts: DurationLearningSample[];
  composantes?: DurationLearningComponents;
}

export type AdaptationProposalType =
  | 'increase_load'
  | 'increase_reps'
  | 'adjust_sets'
  | 'adjust_rest'
  | 'deload_week'
  | 'replace_exercise'
  | 'reorganize_schedule';

export interface AdaptationProposal {
  id: string;
  semaineCle: string;
  type: AdaptationProposalType;
  titre: string;
  raison: string;
  consequence?: string;
  adaptationScope?: 'locale' | 'generale';
  programmeId: number;
  nomProgramme: string;
  exerciceId?: number;
  nomExercice?: string;
  remplacementExerciceId?: number;
  remplacementNom?: string;
  nouveauSeries?: number;
  nouveauRepsMin?: number;
  nouveauRepsMax?: number;
  nouveauReposSec?: number;
  nouveauJours?: WeekdayCode[];
  chargeSuggereeKg?: number;
  statut: 'en_attente' | 'acceptee' | 'refusee';
  createdAt: string;
  appliedAt?: string;
}

export interface AppliedAdaptationRecord {
  id: string;
  proposalId: string;
  type: AdaptationProposalType;
  programmeId: number;
  nomProgramme: string;
  exerciceId?: number;
  nomExercice?: string;
  resume: string;
  consequence?: string;
  appliedAt: string;
}

export type AppLanguage = 'fr' | 'en';

export interface UserPreferences {
  dureeReposDefaut: number; // seconds (e.g. 60, 90, 120)
  sonFinRepos: boolean;
  objectifHebdo: number; // default 0
  tempsTransition?: TransitionSettings;
  langue?: AppLanguage;
}

export interface WorkoutDatabase {
  version: number;
  csvHistoryImported?: boolean;
  nextIds: {
    programme: number;
    seance: number;
    seanceExercice: number;
    serie: number;
  };
  programmes: Programme[];
  seances: Seance[];
  salles?: Salle[];
  preferences: UserPreferences;
  profile?: UserProfile;
  durationLearning?: DurationLearningState;
  adaptationProposals?: AdaptationProposal[];
  adaptationHistory?: AppliedAdaptationRecord[];
  lastWeeklyReviewKey?: string;
  updatedAt?: string;
}

export interface ExerciceSeriePoint {
  numero: number;
  charge: number;
  repetitions: number;
}

export interface ExerciceEvolutionPoint {
  seanceId: number;
  date: string;
  chargeMax: number;
  repetitionsTotales: number;
  volume: number;
  series: ExerciceSeriePoint[];
}

export interface ProgrammeEvolutionPoint {
  seanceId: number;
  programmeId: number;
  nomProgramme: string;
  date: string;
  volume: number;
  repetitionsTotales: number;
  exercicesCompletes: number;
  exercicesTotal: number;
}

export type AppTab = 'accueil' | 'programme' | 'catalogue' | 'historique' | 'progression';
