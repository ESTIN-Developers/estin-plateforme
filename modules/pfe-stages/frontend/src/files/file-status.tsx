import styles from '../ui/ui.module.css';
import { fileStatusText } from './labels';
import type { PfeFile } from './types';

/** Une phrase plutôt qu'une étiquette : la liste des pièces manquantes doit pouvoir aller à la ligne. */
export function FileStatus({ file }: { file: PfeFile }) {
  return (
    <span className={file.status === 'complete' ? styles.success : styles.warning}>
      {fileStatusText(file)}
    </span>
  );
}
