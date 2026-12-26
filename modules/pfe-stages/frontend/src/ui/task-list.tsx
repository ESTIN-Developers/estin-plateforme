import { pagePath } from '../lib/paths';
import styles from './ui.module.css';

/** Ce qui attend la personne, et la page du module où le faire. */
export interface Task {
  text: string;
  to: string;
  link: string;
}

export function TaskList({ tasks }: { tasks: Task[] }) {
  return (
    <ul className={styles.list}>
      {tasks.map(({ text, to, link }) => (
        <li key={text} className={styles.task}>
          <span>{text}</span> <a href={pagePath(to)}>{link}</a>
        </li>
      ))}
    </ul>
  );
}
