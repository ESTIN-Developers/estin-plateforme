'use client';

import { PageHeader } from '@estin/shell-ui';
import { useIdentity } from '../lib/use-identity';
import { subjectsNavItems } from '../subjects/subject-list-page';
import { ModuleNav } from '../ui/module-nav';
import styles from '../ui/ui.module.css';

export function HelpPage() {
  const identity = useIdentity();

  return (
    <>
      {identity.kind === 'ready' && <ModuleNav items={subjectsNavItems(identity.user, 'aide')} />}
      <PageHeader
        title="Aide — PFE IRIS"
        description="Guide rapide du déroulement des projets de fin d’études selon votre rôle."
      />

      <div className={styles['cardGrid']}>
        <section className={styles['card']}>
          <h2 className={styles['cardTitle']}>Étudiant</h2>
          <p className={styles['cardBody']}>
            Consultez le catalogue des sujets validés, déposez jusqu’à 3 candidatures actives avec
            motivation, retirez une candidature en attente si besoin, puis suivez votre dossier PFE
            (mémoire final et rapport de plagiat au format PDF, 10 Mo max) et votre soutenance.
          </p>
          <a className={styles['inlineLink']} href="/pfe-iris/sujets">
            Accéder aux sujets
          </a>
        </section>

        <section className={styles['card']}>
          <h2 className={styles['cardTitle']}>Enseignant</h2>
          <p className={styles['cardBody']}>
            Créez et soumettez jusqu’à 3 sujets par année, corrigez les sujets à modifier, traitez
            les candidatures reçues, affectez les étudiants depuis une candidature acceptée et
            déposez l’autorisation de soutenance PDF.
          </p>
          <a className={styles['inlineLink']} href="/pfe-iris/candidatures">
            Gérer les candidatures
          </a>
        </section>

        <section className={styles['card']}>
          <h2 className={styles['cardTitle']}>Administration</h2>
          <p className={styles['cardBody']}>
            Examinez, validez, renvoyez ou clôturez les sujets ; suivez les étudiants non affectés
            et les anomalies ; gérez créneaux, éligibilité jury et indisponibilités ; programmez et
            archivez les soutenances ; exportez vos rapports filtrés en XLSX ou PDF.
          </p>
          <a className={styles['inlineLink']} href="/pfe-iris/affectations">
            Suivi des affectations
          </a>
        </section>

        <section className={styles['card']}>
          <h2 className={styles['cardTitle']}>Président du jury</h2>
          <p className={styles['cardBody']}>
            Une fois l’heure de début de la soutenance passée, déposez le rapport PDF final depuis
            la fiche de soutenance. Les versions précédentes sont conservées et la lecture est
            réservée à l’administration et au président du jury.
          </p>
          <a className={styles['inlineLink']} href="/pfe-iris/soutenances">
            Voir les soutenances
          </a>
        </section>
      </div>
    </>
  );
}
