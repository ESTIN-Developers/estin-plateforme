import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import {
  Button,
  ConfirmDialog,
  Empty,
  ErrorNotice,
  LinkButton,
  Loading,
  PageHeader,
  StatusBadge,
  Table,
} from '../components/ui.jsx';
import { formatDate } from '../format.js';
import { useToast } from '../toast.jsx';
import { useLoad } from '../useLoad.js';

// UI-3 · My applications: track and withdraw (US-11)
export default function MyApplications() {
  const { data, error, loading, reload } = useLoad('/student/applications');
  const [toWithdraw, setToWithdraw] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function withdraw() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/student/applications/${toWithdraw.id}/withdraw`, { method: 'POST' });
      await reload();
      toast(`Your application to “${toWithdraw.subjectTitle}” was withdrawn.`);
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
      setToWithdraw(null);
    }
  }

  if (loading && !data) return <Loading />;
  if (error) return <ErrorNotice error={error} />;

  return (
    <>
      <PageHeader
        title="My applications"
        subtitle="When a teacher assigns you, your other pending applications are withdrawn automatically."
        actions={
          data.length > 0 && (
            <LinkButton kind="secondary" to="/catalog">
              Browse subjects
            </LinkButton>
          )
        }
      />
      <ErrorNotice error={actionError} />
      {data.length === 0 ? (
        <Empty
          title="No application yet"
          action={<LinkButton to="/catalog">Browse subjects</LinkButton>}
        >
          Choose up to 3 subjects in the catalog and tell each teacher why you are interested.
        </Empty>
      ) : (
        <Table head={['Subject', 'Sent', 'Status', '(Action)']}>
          {data.map((a) => (
            <tr key={a.id}>
              <th scope="row" className="text-left">
                <Link to={`/catalog/${a.subjectId}`} className="font-semibold hover:text-primary">
                  {a.subjectTitle}
                </Link>
              </th>
              <td className="whitespace-nowrap">{formatDate(a.date)}</td>
              <td>
                <StatusBadge status={a.assigned ? 'ASSIGNED' : a.status} />
              </td>
              <td className="text-right">
                {a.canWithdraw && (
                  <Button kind="danger" onClick={() => setToWithdraw(a)}>
                    Withdraw
                  </Button>
                )}
                {a.assigned && (
                  <Link to="/student/pfe" className="font-semibold text-primary">
                    My PFE
                  </Link>
                )}
                {a.status === 'ACCEPTED' && !a.assigned && (
                  <span className="text-[13px] text-muted">The teacher still has to confirm</span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {toWithdraw && (
        <ConfirmDialog
          title="Withdraw this application?"
          confirmLabel="Withdraw"
          kind="danger"
          busy={busy}
          onConfirm={withdraw}
          onCancel={() => setToWithdraw(null)}
        >
          {toWithdraw.subjectTitle}. The teacher will no longer consider you for this subject.
        </ConfirmDialog>
      )}
    </>
  );
}
