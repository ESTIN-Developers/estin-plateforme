import Link from 'next/link';
import { DataTable, PageHeader } from '@estin/shell-ui';
import { MODULES } from '../modules';

export default function HomePage() {
  return (
    <>
      <PageHeader
        title="Plateforme intégrée ESTIN"
        description="Choisissez un module dans le menu ou dans la liste ci-dessous."
      />
      <DataTable
        caption="Modules disponibles"
        columns={[
          {
            key: 'label',
            header: 'Module',
            render: (m) => <Link href={`/${m.id}`}>{m.label}</Link>,
          },
          { key: 'description', header: 'Description' },
          { key: 'id', header: 'Adresse', render: (m) => <code>/{m.id}</code> },
        ]}
        rows={MODULES}
        getRowKey={(m) => m.id}
        emptyMessage="Aucun module n'est encore branché."
      />
    </>
  );
}
