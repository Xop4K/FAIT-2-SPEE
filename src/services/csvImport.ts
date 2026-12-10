import { EXERCICES_BY_NAME } from '../data/catalog';
import {
  extractDateKey,
  generatePlanning,
  saveDatabase,
  savePreImportBackup,
} from './storage';
import type {
  Seance,
  SeanceExercice,
  SerieRecord,
  WorkoutDatabase,
} from '../types/workout';

const MAX_CSV_BYTES = 2 * 1024 * 1024;
const JOUR_TO_PROGRAMME: Record<string, string> = {
  '1': 'Haut A',
  '2': 'Bas A',
  '4': 'Haut B',
  '5': 'Bas B',
};

function parseSemicolonCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ';' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseFrenchDateToIso(raw: string): string | null {
  const parts = raw.trim().split('/');
  if (parts.length !== 3) return null;
  const day = Number(parts[0]);
  const month = Number(parts[1]);
  const year = Number(parts[2]);
  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year) ||
    day < 1 ||
    day > 31 ||
    month < 1 ||
    month > 12 ||
    year < 2000 ||
    year > 2100
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseChargeKg(raw: string): number | null {
  const cleaned = raw
    .replace(/kg/gi, '')
    .replace(',', '.')
    .replace(/[^\d.]/g, '')
    .trim();
  if (!cleaned) return null;
  const val = Number(cleaned);
  if (!Number.isFinite(val) || val < 0 || val > 2000) return null;
  return Math.round(val * 100) / 100;
}

function parseReps(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const val = Number(cleaned);
  if (!Number.isInteger(val) || val < 0 || val > 500) return null;
  return val;
}

export function mergeCsvIntoDatabase(
  csvText: string,
  db: WorkoutDatabase,
): { db: WorkoutDatabase; importedSessions: number; skippedSessions: number } {
  if (csvText.length > MAX_CSV_BYTES) {
    throw new Error('Fichier CSV trop volumineux (limite de 2 Mo).');
  }

  const normalizedText = csvText.replace(/^\uFEFF/, '');
  const rawLines = normalizedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    throw new Error('Le fichier CSV est vide ou ne contient aucune séance.');
  }

  const headers = parseSemicolonCsvLine(rawLines[0]);
  const colIdx = (name: string) => headers.indexOf(name);

  const idxDate = colIdx('Date');
  const idxJour = colIdx('Jour');
  const idxStatut = colIdx('Statut');
  const idxExercice = colIdx('Exercice');
  const idxMateriel = colIdx('Matériel');
  const idxRep1 = colIdx('Rép.1');
  const idxRep2 = colIdx('Rép.2');
  const idxRep3 = colIdx('Rép.3');
  const idxCharge = colIdx('Charge');
  const idxRealisee = colIdx('Séance réalisée (1/0)');
  const idxPrevue = colIdx('Séance prévue (1/0)');

  if (
    idxDate === -1 ||
    idxJour === -1 ||
    idxStatut === -1 ||
    idxExercice === -1 ||
    idxRealisee === -1 ||
    idxPrevue === -1
  ) {
    throw new Error('Colonnes obligatoires introuvables dans le fichier CSV.');
  }

  // Group rows by date string preserving file order
  const grouped = new Map<string, string[][]>();
  for (const line of rawLines.slice(1)) {
    const cols = parseSemicolonCsvLine(line);
    const rawDate = cols[idxDate] ?? '';
    if (!rawDate) continue;
    const existing = grouped.get(rawDate);
    if (existing) {
      existing.push(cols);
    } else {
      grouped.set(rawDate, [cols]);
    }
  }

  const nextIds = { ...db.nextIds };
  const existingDateKeys = new Set(db.seances.map((s) => extractDateKey(s.date)));
  const newSeances: Seance[] = [];
  let importedSessions = 0;
  let skippedSessions = 0;

  for (const [rawDate, rows] of grouped.entries()) {
    const isoDate = parseFrenchDateToIso(rawDate);
    if (!isoDate) continue;

    if (existingDateKeys.has(isoDate)) {
      skippedSessions++;
      continue;
    }

    const markerRow =
      rows.find(
        (r) => (r[idxRealisee] ?? '') === '1' || (r[idxPrevue] ?? '') === '1',
      ) ?? rows[0];

    const jour = (markerRow[idxJour] ?? '').trim();
    const nomProgramme = JOUR_TO_PROGRAMME[jour] ?? `Séance Jour ${jour || '?'}`;
    const programme = db.programmes.find((p) => p.nom === nomProgramme) ?? db.programmes[0];
    const programmeId = programme?.id ?? 1;

    const seanceRealisee = (markerRow[idxRealisee] ?? '') === '1';
    const seanceId = nextIds.seance++;
    const exercices: SeanceExercice[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      let nomEx = (row[idxExercice] ?? '').trim();
      if (nomEx === 'Extensions de mollets') {
        nomEx = 'Extensions de mollets debout';
      }
      if (!nomEx) continue;

      const catalog = EXERCICES_BY_NAME.get(nomEx.toLowerCase());
      const progTarget = programme?.exercices.find(
        (pe) => pe.exerciceId === catalog?.id,
      );

      const reps = [
        parseReps(row[idxRep1] ?? ''),
        parseReps(row[idxRep2] ?? ''),
        parseReps(row[idxRep3] ?? ''),
      ];
      const chargeParsed = parseChargeKg(row[idxCharge] ?? '');
      const rowRealisee =
        (row[idxStatut] ?? '').toLowerCase() === 'réalisée' &&
        reps.some((r) => r !== null);

      const seanceExerciceId = nextIds.seanceExercice++;
      const series: SerieRecord[] = reps.map((repVal, sIdx) => {
        const valid = rowRealisee && repVal !== null;
        return {
          id: nextIds.serie++,
          numero: sIdx + 1,
          charge: valid ? (chargeParsed ?? 0) : null,
          repetitions: valid ? repVal : null,
          statut: valid ? 'validee' : 'non_effectuee',
        };
      });

      exercices.push({
        id: seanceExerciceId,
        exerciceId: catalog?.id ?? 0,
        nom: catalog?.nom ?? nomEx,
        materiel: (row[idxMateriel] ?? '').trim() || catalog?.materiel || '',
        ordre: i + 1,
        nombreSeries: 3,
        repetitionsMin: progTarget?.repetitionsMin ?? 8,
        repetitionsMax: progTarget?.repetitionsMax ?? 15,
        statut: rowRealisee ? 'termine' : 'non_effectue',
        muscles: catalog ? catalog.muscles.map((m) => ({ ...m })) : [],
        series,
      });
    }

    newSeances.push({
      id: seanceId,
      programmeId,
      nomProgramme,
      date: isoDate,
      statut: seanceRealisee ? 'terminee' : 'manquee',
      abandonnee: false,
      exercices,
    });
    existingDateKeys.add(isoDate);
    importedSessions++;
  }

  savePreImportBackup(db);
  const merged = generatePlanning({
    ...db,
    nextIds,
    csvHistoryImported: true,
    seances: [...db.seances, ...newSeances],
  });
  const writeRes = saveDatabase(merged);
  if (!writeRes.ok && !writeRes.indexedDbPending) {
    throw new Error(writeRes.error ?? 'Impossible d’enregistrer les séances importées.');
  }
  return { db: merged, importedSessions, skippedSessions };
}
