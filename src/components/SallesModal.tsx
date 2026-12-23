import { useMemo, useState } from 'react';
import { ArrowLeft, Building2, Check, ChevronDown, Clock, Edit3, Plus, Trash2, Wrench, X } from 'lucide-react';
import {
  canPerformExerciseInSalle,
  EXERCICES_CATALOG,
  getSalleEffectiveMateriels,
  normalizeSalleMateriels,
  SALLE_ALL_EQUIPMENT_NAMES,
  SALLE_EQUIPMENT_GROUPS,
  type SalleEquipmentGroup,
} from '../data/catalog';
import {
  DEFAULT_TRANSITION_SETTINGS,
  formatSecondsCompact,
  resolveGymProfileType,
  TRANSITION_PRESETS,
} from '../services/workoutAdapter';
import type { CustomEquipment, Salle, SalleType, TransitionSettings } from '../types/workout';
import { TransitionEditor } from './TransitionEditor';
import {
  getLocalizedEquipment,
  getLocalizedEquipmentHint,
  useI18n,
} from '../i18n';

interface SallesModalProps {
  salles: Salle[];
  onSaveSalle: (salle: Salle, isNew: boolean) => void;
  onDeleteSalle: (salleId: number) => void;
  onClose: () => void;
  startInCreateMode?: boolean;
}

const DEFAULT_NEW_MATERIELS = ['Poids du corps (sol)', 'Haltères'];

export function SallesModal({
  salles,
  onSaveSalle,
  onDeleteSalle,
  onClose,
  startInCreateMode = false,
}: SallesModalProps) {
  const { tr } = useI18n();
  const [editing, setEditing] = useState<{ salle: Salle; isNew: boolean } | null>(() => {
    if (!startInCreateMode) return null;
    const nextId = Math.max(0, ...salles.map((s) => s.id)) + 1;
    return {
      isNew: true,
      salle: { id: nextId, nom: '', materiels: [...DEFAULT_NEW_MATERIELS] },
    };
  });

  const openCreate = () => {
    const nextId = Math.max(0, ...salles.map((s) => s.id)) + 1;
    setEditing({
      isNew: true,
      salle: { id: nextId, nom: '', materiels: [...DEFAULT_NEW_MATERIELS] },
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={tr("Gestion des salles d'entraînement", 'Gym management')}
    >
      <div className="w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#17171F] border border-white/[0.08] p-6 space-y-5">
        {editing ? (
          <SalleEditor
            initial={editing.salle}
            isNew={editing.isNew}
            onBack={() => setEditing(null)}
            onClose={onClose}
            onSave={(saved) => {
              onSaveSalle(saved, editing.isNew);
              setEditing(null);
            }}
          />
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#8B5CF6]/15 flex items-center justify-center text-[#8B5CF6] shrink-0">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#F5F5F7]">
                    {tr('Mes salles', 'My gyms')}
                  </h2>
                  <p className="text-xs text-[#A1A1AA]">
                    {tr(
                      'Définis précisément le matériel et les machines de chaque salle.',
                      'Specify the exact equipment and machines available at each gym.',
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={tr('Fermer', 'Close')}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] flex items-center justify-center text-[#A1A1AA] hover:text-white shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {salles.length === 0 ? (
              <div className="rounded-2xl bg-[#23232E] p-6 text-center space-y-3">
                <p className="text-sm font-semibold text-[#F5F5F7]">
                  {tr('Aucune salle enregistrée', 'No gyms saved yet')}
                </p>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  {tr(
                    'Crée une ou plusieurs salles (Home Gym, salle de sport, voyage...) avec tes types de poulies, bancs et machines.',
                    'Create one or more gyms (Home Gym, commercial gym, travel...) with your cables, benches, and machines.',
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {salles.map((salle) => {
                  const effectiveList = getSalleEffectiveMateriels(salle);
                  const set = new Set(effectiveList);
                  const realizableCount = EXERCICES_CATALOG.filter((ex) =>
                    canPerformExerciseInSalle(ex, set),
                  ).length;
                  const customCount = salle.materielsPersonnalises?.length ?? 0;

                  return (
                    <div
                      key={salle.id}
                      className="rounded-2xl bg-[#23232E] p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#F5F5F7] truncate">{salle.nom}</p>
                        <p className="text-xs text-[#A1A1AA] tabular-nums mt-0.5">
                          {tr(
                            `${salle.materiels.length + customCount} équipement${salle.materiels.length + customCount > 1 ? 's' : ''} · ${realizableCount} exercices réalisables${salle.tempsTransition ? ' · Temps matériel réglés' : ''}`,
                            `${salle.materiels.length + customCount} item${salle.materiels.length + customCount !== 1 ? 's' : ''} · ${realizableCount} available exercises${salle.tempsTransition ? ' · Setup times set' : ''}`,
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setEditing({
                              isNew: false,
                              salle: { ...salle, materiels: [...salle.materiels] },
                            })
                          }
                          aria-label={tr(`Modifier ${salle.nom}`, `Edit ${salle.nom}`)}
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-[#17171F] hover:bg-[#0B0B0F] text-[#B794F6] flex items-center justify-center transition-colors"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSalle(salle.id)}
                          aria-label={tr(`Supprimer ${salle.nom}`, `Delete ${salle.nom}`)}
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-[#17171F] hover:bg-[#0B0B0F] text-[#EF4444] flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={openCreate}
              className="w-full min-h-[48px] rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {tr('Créer une salle', 'Create a gym')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function SalleEditor({
  initial,
  isNew,
  onBack,
  onClose,
  onSave,
}: {
  initial: Salle;
  isNew: boolean;
  onBack: () => void;
  onClose: () => void;
  onSave: (salle: Salle) => void;
}) {
  const { lang, tr } = useI18n();
  const [nom, setNom] = useState(initial.nom);
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(normalizeSalleMateriels(initial.materiels)),
  );
  const [customEquipments, setCustomEquipments] = useState<CustomEquipment[]>(
    () => initial.materielsPersonnalises?.map((c) => ({ ...c })) ?? [],
  );
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState(
    SALLE_ALL_EQUIPMENT_NAMES[0] ?? 'Poulie haute',
  );
  const [customSetupSec, setCustomSetupSec] = useState(240);
  const [customSectionOpen, setCustomSectionOpen] = useState(
    () => (initial.materielsPersonnalises?.length ?? 0) > 0,
  );
  const [openGroups, setOpenGroups] = useState<Set<SalleEquipmentGroup['id']>>(
    () => new Set<SalleEquipmentGroup['id']>(['poulies', 'libres']),
  );
  const [tempsTransition, setTempsTransition] = useState<TransitionSettings>(
    () => initial.tempsTransition ?? { ...DEFAULT_TRANSITION_SETTINGS },
  );
  const [typeSalle, setTypeSalle] = useState<SalleType>(() =>
    resolveGymProfileType(initial, initial.tempsTransition),
  );
  const [transitionsOpen, setTransitionsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveEquipmentSet = useMemo(
    () =>
      new Set([
        ...Array.from(selected),
        ...customEquipments.map((c) => c.categorieReference),
      ]),
    [selected, customEquipments],
  );

  const realizableCount = useMemo(
    () =>
      EXERCICES_CATALOG.filter((ex) =>
        canPerformExerciseInSalle(ex, effectiveEquipmentSet),
      ).length,
    [effectiveEquipmentSet],
  );

  const toggleEquipment = (name: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleGroupOpen = (id: SalleEquipmentGroup['id']) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllInGroup = (group: SalleEquipmentGroup) => {
    const names = group.options.map((o) => o.name);
    const allSelected = names.every((n) => selected.has(n));
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const n of names) next.delete(n);
      } else {
        for (const n of names) next.add(n);
      }
      return next;
    });
  };

  const applyPreset = (
    items: string[],
    presetKind?: 'commercial' | 'home_standard' | 'home_modulable',
  ) => {
    setSelected(new Set(items));
    if (presetKind) {
      const found = TRANSITION_PRESETS.find((p) => p.id === presetKind);
      if (found) {
        setTypeSalle(found.salleType);
        setTempsTransition({ ...found.settings });
      }
    }
  };

  const handleAddCustomEquipment = () => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    const nextId = Math.max(0, ...customEquipments.map((c) => c.id)) + 1;
    setCustomEquipments((prev) => [
      ...prev,
      {
        id: nextId,
        nom: trimmed.slice(0, 60),
        categorieReference: customCategory,
        tempsInstallationSec: Math.max(0, Math.min(1200, customSetupSec)),
      },
    ]);
    setCustomName('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nom.trim();
    if (!trimmed) {
      setError(tr('Donne un nom à cette salle.', 'Please enter a name for this gym.'));
      return;
    }
    if (selected.size === 0 && customEquipments.length === 0) {
      setError(
        tr(
          'Sélectionne au moins un équipement (ex : Poids du corps (sol)).',
          'Select at least one equipment item (e.g. Bodyweight (Floor)).',
        ),
      );
      return;
    }
    const effectiveType: SalleType =
      customEquipments.length > 0 && typeSalle === 'home_gym' ? 'modulable' : typeSalle;
    onSave({
      id: initial.id,
      nom: trimmed,
      materiels: Array.from(selected),
      ...(customEquipments.length > 0 ? { materielsPersonnalises: customEquipments } : {}),
      tempsTransition,
      typeSalle: effectiveType,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={tr('Retour à la liste des salles', 'Back to gyms list')}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] flex items-center justify-center text-[#A1A1AA] hover:text-white shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="text-lg font-bold text-[#F5F5F7] truncate">
            {isNew
              ? tr('Nouvelle salle', 'New gym')
              : tr(`Modifier ${initial.nom}`, `Edit ${initial.nom}`)}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={tr('Fermer', 'Close')}
          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#23232E] flex items-center justify-center text-[#A1A1AA] hover:text-white shrink-0"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="salle-nom" className="text-xs font-semibold text-[#A1A1AA]">
          {tr('Nom de la salle', 'Gym name')}
        </label>
        <input
          id="salle-nom"
          type="text"
          maxLength={60}
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          placeholder={tr(
            'Ex : Home Gym, Salle de quartier, Voyage...',
            'e.g. Home Gym, Local Gym, Travel...',
          )}
          className="w-full min-h-[46px] rounded-xl bg-[#23232E] px-4 text-sm text-white placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
        />
      </div>

      {/* Quick Presets */}
      <div className="space-y-2">
        <span className="text-xs font-semibold text-[#A1A1AA] block">
          {tr('Pré-remplissage rapide', 'Quick presets')}
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => applyPreset(['Poids du corps (sol)'], 'home_standard')}
            className="min-h-[36px] px-3 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-[#F5F5F7] transition-colors"
          >
            {tr('Poids du corps', 'Bodyweight')}
          </button>
          <button
            type="button"
            onClick={() =>
              applyPreset(
                [
                  'Poids du corps (sol)',
                  'Haltères',
                  'Barre droite',
                  'Banc inclinable / déclinable',
                  'Rack à squat / Cage',
                  'Barre de traction',
                  'Élastiques',
                ],
                'home_standard',
              )
            }
            className="min-h-[36px] px-3 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-[#F5F5F7] transition-colors"
          >
            Home Gym
          </button>
          <button
            type="button"
            onClick={() => applyPreset(SALLE_ALL_EQUIPMENT_NAMES, 'commercial')}
            className="min-h-[36px] px-3 rounded-xl bg-[#23232E] hover:bg-[#2C2C3A] text-xs font-semibold text-[#F5F5F7] transition-colors"
          >
            {tr('Salle complète', 'Full gym')}
          </button>
          <button
            type="button"
            onClick={() => applyPreset([])}
            className="min-h-[36px] px-3 rounded-xl bg-[#23232E]/60 hover:bg-[#23232E] text-xs font-medium text-[#A1A1AA] transition-colors"
          >
            {tr('Tout décocher', 'Clear all')}
          </button>
        </div>
      </div>

      {/* Grouped Equipment Accordions */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#A1A1AA]">
            {tr(`Équipements (${selected.size})`, `Equipment (${selected.size})`)}
          </span>
          <span className="text-xs text-[#B794F6] font-semibold tabular-nums">
            {tr(
              `${realizableCount} exercices réalisables`,
              `${realizableCount} available exercises`,
            )}
          </span>
        </div>

        <div className="space-y-2">
          {SALLE_EQUIPMENT_GROUPS.map((group) => {
            const isOpen = openGroups.has(group.id);
            const selectedInGroup = group.options.filter((o) => selected.has(o.name)).length;
            const allSelected = selectedInGroup === group.options.length;

            return (
              <div
                key={group.id}
                className="rounded-2xl bg-[#23232E]/70 border border-white/[0.06] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleGroupOpen(group.id)}
                    className="flex-1 flex items-center gap-2 text-left min-h-[36px]"
                  >
                    <ChevronDown
                      className={`h-4 w-4 text-[#A1A1AA] transition-transform shrink-0 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-bold text-[#F5F5F7]">
                      {getLocalizedEquipment(group.label, lang)}
                    </span>
                    <span className="text-[11px] font-semibold text-[#B794F6] tabular-nums">
                      {selectedInGroup}/{group.options.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleAllInGroup(group)}
                    className="text-[11px] font-semibold text-[#A1A1AA] hover:text-white px-2 py-1 rounded-lg transition-colors shrink-0"
                  >
                    {allSelected ? tr('Tout retirer', 'Clear all') : tr('Tout cocher', 'Select all')}
                  </button>
                </div>

                {isOpen && (
                  <div className="px-3 pb-3 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {group.options.map((opt) => {
                      const active = selected.has(opt.name);
                      const hint = getLocalizedEquipmentHint(opt.hint, lang);
                      return (
                        <button
                          key={opt.name}
                          type="button"
                          onClick={() => toggleEquipment(opt.name)}
                          className={`min-h-[46px] px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 border transition-colors ${
                            active
                              ? 'bg-[#35234F] border-[#8B5CF6] text-white'
                              : 'bg-[#17171F] border-transparent text-[#A1A1AA] hover:text-white'
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold leading-snug">
                              {getLocalizedEquipment(opt.name, lang)}
                            </span>
                            <span className="block text-[11px] opacity-70 truncate">
                              {hint ? hint : tr(`${opt.count} exercices`, `${opt.count} exercises`)}
                            </span>
                          </span>
                          {active && (
                            <Check className="h-3.5 w-3.5 text-[#B794F6] shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom equipment & particular setups */}
      <div className="rounded-2xl bg-[#23232E]/70 border border-white/[0.06] overflow-hidden">
        <button
          type="button"
          onClick={() => setCustomSectionOpen((v) => !v)}
          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left min-h-[46px]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Wrench className="h-4 w-4 text-[#B794F6] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#F5F5F7]">
                {tr(
                  `Matériel personnalisé (${customEquipments.length})`,
                  `Custom equipment (${customEquipments.length})`,
                )}
              </p>
              <p className="text-[11px] text-[#A1A1AA] truncate">
                {tr(
                  'Ex. : poulie sur barre de traction, sangles, accessoires maison',
                  'e.g. pulley on pull-up bar, straps, home accessories',
                )}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-[#A1A1AA] transition-transform shrink-0 ${
              customSectionOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {customSectionOpen && (
          <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-white/[0.06]">
            {customEquipments.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {customEquipments.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#17171F] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{item.nom}</p>
                      <p className="text-[11px] text-[#A1A1AA] truncate tabular-nums">
                        {tr('Équivalent :', 'Equivalent:')}{' '}
                        {getLocalizedEquipment(item.categorieReference, lang)} ·{' '}
                        {formatSecondsCompact(item.tempsInstallationSec)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCustomEquipments((prev) => prev.filter((c) => c.id !== item.id))
                      }
                      aria-label={tr(`Supprimer ${item.nom}`, `Remove ${item.nom}`)}
                      className="min-h-[36px] min-w-[36px] rounded-lg bg-[#23232E] text-[#EF4444] flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl bg-[#17171F] p-3 space-y-2.5">
              <input
                type="text"
                maxLength={60}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={tr(
                  'Nom (ex : Kit poulie sur barre de traction)',
                  'Name (e.g. Pulley kit on pull-up bar)',
                )}
                className="w-full min-h-[40px] rounded-lg bg-[#23232E] px-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label={tr('Catégorie équivalente du catalogue', 'Equivalent catalog category')}
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  className="min-h-[40px] rounded-lg bg-[#23232E] px-2.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                >
                  {SALLE_ALL_EQUIPMENT_NAMES.map((name) => (
                    <option key={name} value={name}>
                      {tr('Équivalent :', 'Equivalent:')} {getLocalizedEquipment(name, lang)}
                    </option>
                  ))}
                </select>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#23232E] px-3 min-h-[40px]">
                  <span className="text-[11px] text-[#A1A1AA]">{tr('Installation', 'Setup')}</span>
                  <select
                    aria-label={tr("Temps d'installation en secondes", 'Setup time in seconds')}
                    value={customSetupSec}
                    onChange={(e) => setCustomSetupSec(Number(e.target.value))}
                    className="bg-transparent text-xs font-bold text-[#B794F6] focus:outline-none"
                  >
                    {[60, 120, 180, 240, 300, 360, 420, 480, 600].map((s) => (
                      <option key={s} value={s} className="bg-[#17171F] text-white">
                        {formatSecondsCompact(s)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="button"
                disabled={!customName.trim()}
                onClick={handleAddCustomEquipment}
                className="w-full min-h-[38px] rounded-xl bg-[#35234F] hover:bg-[#432B63] disabled:opacity-40 text-xs font-bold text-[#B794F6] flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {tr('Ajouter ce matériel personnalisé', 'Add custom equipment')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible equipment transition & setup timing */}
      <div className="rounded-2xl bg-[#23232E]/70 border border-white/[0.06] overflow-hidden">
        <button
          type="button"
          onClick={() => setTransitionsOpen((v) => !v)}
          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left min-h-[46px]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="h-4 w-4 text-[#8B5CF6] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#F5F5F7]">
                {tr(
                  'Temps d’installation & transitions matériel',
                  'Equipment setup & transition times',
                )}
              </p>
              <p className="text-[11px] text-[#A1A1AA] truncate tabular-nums">
                {tr(
                  `Poulies ${formatSecondsCompact(tempsTransition.pouliesSec)} · Barres ${formatSecondsCompact(tempsTransition.barresSec)} · Haltères ${formatSecondsCompact(tempsTransition.halteresSec)}`,
                  `Cables ${formatSecondsCompact(tempsTransition.pouliesSec)} · Barbells ${formatSecondsCompact(tempsTransition.barresSec)} · Dumbbells ${formatSecondsCompact(tempsTransition.halteresSec)}`,
                )}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-[#A1A1AA] transition-transform shrink-0 ${
              transitionsOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {transitionsOpen && (
          <div className="px-3.5 pb-3.5 pt-1">
            <TransitionEditor value={tempsTransition} onChange={setTempsTransition} />
          </div>
        )}
      </div>

      {error && <p className="text-xs font-medium text-[#EF4444]">{error}</p>}

      <button
        type="submit"
        className="w-full min-h-[48px] rounded-2xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-sm font-bold transition-colors"
      >
        {tr('Enregistrer la salle', 'Save gym')}
      </button>
    </form>
  );
}
