// Met en forme un fichier généré avec la configuration Prettier du dépôt (vérifiée par la CI),
// pour que « générer » puis « vérifier le format » donnent le même résultat.
import { format, resolveConfig } from 'prettier';

export async function formatGenerated(filePath, content) {
  const options = (await resolveConfig(filePath)) ?? {};
  return format(content, { ...options, filepath: filePath });
}
