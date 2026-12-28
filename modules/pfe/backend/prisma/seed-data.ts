// Jeu de démonstration du module PFE (campagne 2026-2027, celle du jeu de données de P2).
// Personnes, désignées par leur identifiant ; noms et e-mails restent dans le référentiel (loi 18-07) :
// - celles qui se connectent (enseignants, scolarité, étudiant ETUDIANT_PFE) sont des comptes de
//   test de P1 (platform/identity/docs/comptes-de-test.md) ;
// - les autres étudiants (candidatures, affectations) sont des étudiants fictifs de 3CS, inscrits
//   cette année, du jeu de données de P2 (platform/core-data/data/students.json), sans compte :
//   le PFE est réservé aux étudiants de dernière année (R46). `etu-0001` (1CP) et `etu-0055` (1CS),
//   comptes de test de P1, n'ont aucune donnée PFE : ils voient la raison « réservé ».
// Salle : `sal-c101` du référentiel. Les dates sont en heure d'Alger (UTC+1, sans heure d'été).
// Pièces : PDF fictifs d'une page, rangés par le service de stockage du module (`storage/`).
import type { PrismaClient, TypeDocument } from '../src/generated/prisma/client.js';
import { documentFileName } from '../src/projects/projects.dto.js';
import type { StorageService, StoredFile } from '../src/storage/storage.service.js';

const ETUDIANT_PFE = 'etu-0083'; // Karim Ouali, 3CS IA : compte de test de P1 (étudiant connecté)
const ETUDIANT_IA = 'etu-0084'; // 3CS IA, inscrit (P2, sans compte)
const ETUDIANT_CYB = 'etu-0091'; // 3CS cybersécurité, inscrite (P2, sans compte)
const ENCADRANTE = 'ens-0010'; // Meriem Lounis, encadrante PFE
const ENSEIGNANTE_CP = 'ens-0001';
const ENSEIGNANT_CP = 'ens-0002';
const PRESIDENT = 'ens-0009'; // chef du département IA
const EXAMINATRICE = 'ens-0018';
const SCOLARITE = 'adm-0001';

/** Promotions des étudiants (`cohortId` de leur fiche P2), relevées comme le ferait le service. */
const PROMOTION: Record<string, string> = {
  [ETUDIANT_PFE]: 'pro-2026-3cs-ia',
  [ETUDIANT_IA]: 'pro-2026-3cs-ia',
  [ETUDIANT_CYB]: 'pro-2026-3cs-cyb',
};

const jour = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const alger = (iso: string, heure: string) => new Date(`${iso}T${heure}:00.000+01:00`);

interface SujetDemo {
  ref: string;
  teacherId: string;
  titre: string;
  domaine: string;
  technologies: string[];
  statut: 'BROUILLON' | 'SOUMIS' | 'VALIDE';
}

const SUJETS: SujetDemo[] = [
  {
    ref: 'PFE-2027-001',
    teacherId: ENCADRANTE,
    titre: "Détection d'anomalies dans des journaux applicatifs par apprentissage profond",
    domaine: 'Intelligence artificielle',
    technologies: ['Python', 'PyTorch'],
    statut: 'VALIDE',
  },
  {
    ref: 'PFE-2027-002',
    teacherId: ENCADRANTE,
    titre: 'Résumé automatique de documents pédagogiques en arabe et en français',
    domaine: 'Intelligence artificielle',
    technologies: ['Python', 'Transformers'],
    statut: 'VALIDE',
  },
  {
    ref: 'PFE-2027-003',
    teacherId: ENSEIGNANTE_CP,
    titre: "Plateforme d'exercices de mathématiques corrigés automatiquement",
    domaine: 'Génie logiciel',
    technologies: ['TypeScript', 'NestJS', 'PostgreSQL'],
    statut: 'VALIDE',
  },
  {
    ref: 'PFE-2027-004',
    teacherId: ENSEIGNANTE_CP,
    titre: 'Tableau de bord du suivi des absences en cycle préparatoire',
    domaine: 'Données',
    technologies: ['Python', 'SQL'],
    statut: 'SOUMIS',
  },
  {
    ref: 'PFE-2027-005',
    teacherId: ENSEIGNANT_CP,
    titre: "Simulation de réseaux de capteurs pour l'irrigation agricole",
    domaine: 'Systèmes embarqués',
    technologies: ['C', 'Contiki'],
    statut: 'VALIDE',
  },
  {
    ref: 'PFE-2027-006',
    teacherId: ENSEIGNANT_CP,
    titre: "Application mobile d'orientation dans les locaux de l'école",
    domaine: 'Web et mobile',
    technologies: ['Kotlin'],
    statut: 'BROUILLON',
  },
];

/**
 * Pièces du dossier complet (sujet PFE-2027-001, étudiant ETUDIANT_PFE), déposées avant la
 * programmation : l'autorisation par l'encadrante, le mémoire et le rapport de plagiat par l'étudiant.
 */
const PIECES_DOSSIER_COMPLET: {
  type: TypeDocument;
  titre: string;
  deposeParId: string;
  le: Date;
}[] = [
  {
    type: 'AUTORISATION',
    titre: 'Autorisation de soutenance',
    deposeParId: ENCADRANTE,
    le: alger('2026-12-13', '10:00'),
  },
  {
    type: 'MEMOIRE',
    titre: 'Mémoire final',
    deposeParId: ETUDIANT_PFE,
    le: alger('2026-12-14', '10:00'),
  },
  {
    type: 'PLAGIAT',
    titre: 'Rapport de plagiat',
    deposeParId: ETUDIANT_PFE,
    le: alger('2026-12-14', '10:30'),
  },
];

/**
 * PDF fictif d'une page (Helvetica, texte en Latin-1 seulement) : une vraie pièce, que le
 * téléchargement sert comme les autres.
 */
function pdfFictif(lignes: string[]): Buffer {
  const texte = lignes
    .map((ligne, i) => {
      const echappee = ligne.replace(/[()\\]/g, '\\$&');
      return `BT /F1 ${i === 0 ? 16 : 11} Tf 56 ${780 - i * 24} Td (${echappee}) Tj ET`;
    })
    .join('\n');
  const objets = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ' +
      '/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${Buffer.byteLength(texte, 'latin1')} >>\nstream\n${texte}\nendstream`,
  ];
  // Latin-1 : un caractère par octet, les positions de la table des renvois sont des longueurs.
  let pdf = '%PDF-1.4\n';
  const positions = objets.map((corps, i) => {
    const position = pdf.length;
    pdf += `${i + 1} 0 obj\n${corps}\nendobj\n`;
    return position;
  });
  const renvois = pdf.length;
  pdf +=
    `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n` +
    positions.map((position) => `${String(position).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${renvois}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

/** Texte de recherche du catalogue : minuscules, sans accents (comme l'ancienne application). */
const normaliser = (texte: string) =>
  texte
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * Remplit une base vide (schéma `pfe` migré) : une campagne ouverte, 6 sujets de 3 enseignants,
 * 6 candidatures de 3 étudiants et 2 affectations :
 * - PFE-2027-001 (ETUDIANT_PFE) : dossier complet (3 pièces, fichiers rangés par `storage`) et
 *   soutenance programmée en `sal-c101` (salle ouverte aux soutenances) avec un jury de 3 membres ;
 * - PFE-2027-002 (ETUDIANT_CYB) : dossier vide, sans soutenance, pour montrer le dépôt des pièces
 *   (autorisation par l'encadrante, puis mémoire et rapport de plagiat) jusqu'à la programmation.
 * Ne fait rien si une campagne existe déjà ; renvoie alors `false`. Si l'écriture en base échoue,
 * les fichiers déjà rangés sont retirés.
 */
export async function seedPfe(
  prisma: PrismaClient,
  storage: Pick<StorageService, 'save' | 'remove'>,
): Promise<boolean> {
  if (await prisma.campagne.count()) return false;

  const ref = 'PFE-2027-001';
  const titre = SUJETS.find((s) => s.ref === ref)?.titre ?? ref;
  const fichiers: StoredFile[] = [];
  try {
    for (const piece of PIECES_DOSSIER_COMPLET) {
      fichiers.push(
        await storage.save(
          pdfFictif([
            piece.titre,
            `${ref} - ${titre}`,
            'Pièce fictive du jeu de démonstration du module PFE (aucune donnée réelle).',
          ]),
        ),
      );
    }
    await remplir(prisma, fichiers);
  } catch (error) {
    await Promise.all(
      fichiers.map((fichier) => storage.remove(fichier.key).catch(() => undefined)),
    );
    throw error;
  }
  return true;
}

/** Écriture en base, en une transaction ; `fichiers` : pièces du dossier complet, dans l'ordre. */
async function remplir(prisma: PrismaClient, fichiers: StoredFile[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const campagne = await tx.campagne.create({
      data: {
        annee: '2026-2027',
        active: true,
        finPropositions: jour('2026-11-30'),
        publicationSujets: jour('2026-12-07'),
        ouvertureCandidatures: jour('2026-12-07'),
        clotureCandidatures: jour('2027-01-15'),
      },
    });

    const sujets = new Map<string, number>();
    const sujet = (ref: string) => {
      const id = sujets.get(ref);
      if (id === undefined) throw new Error(`Sujet ${ref} absent du jeu de démonstration`);
      return id;
    };
    for (const s of SUJETS) {
      const soumis = s.statut !== 'BROUILLON';
      const cree = await tx.sujet.create({
        data: {
          ref: s.ref,
          campagneId: campagne.id,
          teacherId: s.teacherId,
          titre: s.titre,
          domaine: s.domaine,
          description: `${s.titre}. Sujet fictif du jeu de démonstration.`,
          problematique: 'Problématique à préciser avec l’encadrant.',
          objectifs: ['Étudier l’existant', 'Réaliser un prototype', 'Évaluer les résultats'],
          technologies: s.technologies,
          competences: 'Programmation, rédaction scientifique',
          capacite: 2,
          statut: s.statut,
          recherche: normaliser([s.titre, s.domaine, ...s.technologies].join(' ')),
          soumisLe: soumis ? alger('2026-11-25', '10:00') : null,
          decideLe: s.statut === 'VALIDE' ? alger('2026-12-03', '10:00') : null,
        },
      });
      sujets.set(s.ref, cree.id);
    }

    const candidature = (
      ref: string,
      studentId: string,
      statut: 'EN_ATTENTE' | 'ACCEPTEE' | 'REFUSEE' | 'RETIREE',
      motif: string | null = null,
    ) =>
      tx.candidature.create({
        data: {
          sujetId: sujet(ref),
          studentId,
          promotionId: PROMOTION[studentId] ?? null,
          message: 'Ce sujet correspond à mon projet professionnel.',
          statut,
          motif,
          envoyeeLe: alger('2026-12-09', '14:00'),
          decideeLe: statut === 'EN_ATTENTE' ? null : alger('2026-12-12', '11:00'),
        },
      });

    const acceptee = await candidature('PFE-2027-001', ETUDIANT_PFE, 'ACCEPTEE');
    await candidature(
      'PFE-2027-003',
      ETUDIANT_PFE,
      'RETIREE',
      'Retirée automatiquement : affectation au sujet PFE-2027-001',
    );
    await candidature('PFE-2027-001', ETUDIANT_IA, 'EN_ATTENTE');
    await candidature('PFE-2027-002', ETUDIANT_IA, 'EN_ATTENTE');
    const accepteeCyb = await candidature('PFE-2027-002', ETUDIANT_CYB, 'ACCEPTEE');
    await candidature(
      'PFE-2027-005',
      ETUDIANT_CYB,
      'REFUSEE',
      'Le sujet demande des bases en systèmes embarqués.',
    );

    const affectation = await tx.affectation.create({
      data: {
        studentId: ETUDIANT_PFE,
        promotionId: PROMOTION[ETUDIANT_PFE] ?? null,
        sujetId: sujet('PFE-2027-001'),
        candidatureId: acceptee.id,
        affecteParId: ENCADRANTE,
        affecteLe: alger('2026-12-12', '11:00'),
      },
    });
    for (const [i, piece] of PIECES_DOSSIER_COMPLET.entries()) {
      const fichier = fichiers[i];
      if (!fichier) throw new Error(`Fichier de la pièce ${piece.type} absent`);
      await tx.document.create({
        data: {
          affectationId: affectation.id,
          type: piece.type,
          version: 1,
          nomFichier: documentFileName('PFE-2027-001', piece.type, 1),
          cleStockage: fichier.key,
          taille: fichier.size,
          sha256: fichier.sha256,
          deposeParId: piece.deposeParId,
          deposeLe: piece.le,
        },
      });
    }

    // Dossier encore vide : l'encadrante dépose d'abord l'autorisation de soutenance.
    await tx.affectation.create({
      data: {
        studentId: ETUDIANT_CYB,
        promotionId: PROMOTION[ETUDIANT_CYB] ?? null,
        sujetId: sujet('PFE-2027-002'),
        candidatureId: accepteeCyb.id,
        affecteParId: ENCADRANTE,
        affecteLe: alger('2026-12-12', '11:00'),
      },
    });

    await tx.plageSoutenance.create({
      data: { date: jour('2027-06-15'), debut: '08:30', fin: '12:00' },
    });
    await tx.disponibiliteSalle.create({
      data: { roomId: 'sal-c101', disponible: true, equipement: 'Vidéoprojecteur' },
    });

    const debut = alger('2027-06-15', '09:00');
    await tx.soutenance.create({
      data: {
        ref: 'S-0001',
        affectationId: affectation.id,
        roomId: 'sal-c101',
        debut,
        fin: new Date(debut.getTime() + campagne.dureeSoutenanceMin * 60_000),
        programmeeParId: SCOLARITE,
        programmeeLe: alger('2026-12-15', '09:30'),
        jury: {
          create: [
            { teacherId: PRESIDENT, role: 'PRESIDENT' },
            { teacherId: EXAMINATRICE, role: 'EXAMINATEUR' },
            { teacherId: ENCADRANTE, role: 'ENCADRANT' },
          ],
        },
      },
    });
  });
}
