// The documents of a PFE file: who has uploaded what, and the upload buttons.
import { useRef, useState } from 'react';
import { download, upload } from '../api.js';
import { useAuth } from '../auth.jsx';
import { formatDate, formatSize } from '../format.js';
import { useToast } from '../toast.jsx';
import Icon from './icons.jsx';
import { Button, ErrorNotice } from './ui.jsx';

const MAX_SIZE = 10 * 1024 * 1024; // BR12; the server checks it again
const NAMES = {
  AUTHORIZATION: 'Defense authorization',
  THESIS: 'Final thesis',
  PLAGIARISM: 'Plagiarism report',
  DEFENSE_REPORT: 'Defense report',
};
const REQUIRED = ['AUTHORIZATION', 'THESIS', 'PLAGIARISM'];

// A button that asks for a PDF and sends it.
export function UploadButton({
  path,
  fields,
  label = 'Upload PDF',
  name,
  kind,
  disabled,
  onDone,
  onError,
}) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  async function send(e) {
    const file = e.target.files[0];
    e.target.value = ''; // the same file can be chosen again after an error
    if (!file) return;
    onError(null);
    if (file.size > MAX_SIZE)
      return onError(new Error(`${file.name} is over 10 MB. Upload a smaller PDF.`));
    setBusy(true);
    try {
      await upload(path, file, fields);
      await onDone();
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        kind={kind}
        disabled={disabled || busy}
        aria-label={`${label}: ${name}`}
        onClick={() => input.current.click()}
      >
        <Icon name="upload" className="size-4" /> {busy ? 'Uploading…' : label}
      </Button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={send} />
    </>
  );
}

export function DownloadButton({ document: d, label = 'Download', onError }) {
  return (
    <button
      type="button"
      aria-label={`${label}: ${NAMES[d.type]}`}
      onClick={() => download(`/documents/${d.id}`, d.fileName).catch(onError)}
      className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary hover:text-primary-dark"
    >
      <Icon name="download" className="size-4" /> {label}
    </button>
  );
}

export default function Documents({ file, onChange }) {
  const { user } = useAuth();
  const toast = useToast();
  const [error, setError] = useState(null);
  const types = [
    ...REQUIRED,
    ...file.documents.filter((d) => d.type === 'DEFENSE_REPORT').map((d) => d.type),
  ];
  const authorized = file.documents.some((d) => d.type === 'AUTHORIZATION');
  const student = user.role === 'ETUDIANT';

  const explain = (type) => {
    if (file.canUpload.includes(type)) return 'PDF, 10 MB at most';
    if (type === 'AUTHORIZATION') return 'Expected from the supervisor';
    return authorized ? 'Expected from the student' : 'Possible once the authorization is uploaded';
  };

  return (
    <div>
      {error && (
        <div className="mt-4">
          <ErrorNotice error={error} />
        </div>
      )}
      <ul className="divide-y divide-line">
        {types.map((type) => {
          const d = file.documents.find((x) => x.type === type);
          const canUpload = file.canUpload.includes(type);
          return (
            <li key={type} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
              <span
                className={`flex size-9 shrink-0 items-center justify-center rounded-full ${d ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}
              >
                <Icon name={d ? 'check' : 'waiting'} />
              </span>
              <div className="min-w-0 flex-1 basis-52">
                <div className="font-semibold">
                  {NAMES[type]} <span className="sr-only">{d ? '(received)' : '(missing)'}</span>
                </div>
                <div className="text-[13px] text-muted [overflow-wrap:anywhere]">
                  {d
                    ? `${d.fileName} · ${formatSize(d.size)} · ${formatDate(d.uploadedAt)}, by ${d.uploadedBy}${d.version > 1 ? ` · version ${d.version}` : ''}`
                    : explain(type)}
                </div>
              </div>
              <div className="flex items-center gap-4">
                {d && <DownloadButton document={d} onError={setError} />}
                {(canUpload || (student && !d && type !== 'AUTHORIZATION')) && (
                  <UploadButton
                    path={`/files/${file.assignmentId}/documents`}
                    fields={{ type }}
                    name={NAMES[type]}
                    label={d ? 'Replace' : 'Upload PDF'}
                    kind={d ? 'secondary' : 'primary'}
                    disabled={!canUpload}
                    onError={setError}
                    onDone={async () => {
                      toast(`${NAMES[type]} ${d ? 'replaced' : 'uploaded'}.`);
                      await onChange();
                    }}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
