import { createResource, Show } from 'solid-js';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { periodeAkademikController } from '../../controllers/periodeAkademikController';
import { prodiController } from '../../controllers/prodiController';
import { Input } from '../ui/Input';

/**
 * Filter seragam Program Studi + Periode Semester untuk halaman perangkat kurikulum OBE.
 * Terhubung ke WorkspaceContext sehingga pilihan berlaku lintas halaman.
 */
export function ProdiPeriodeFilter(props: { showProdi?: boolean; showPeriode?: boolean; periodeLabel?: string }) {
  const workspace = useWorkspace();
  const [prodis] = createResource(() => prodiController.getAll(undefined, 1, 100));
  const [periodes] = createResource(() => periodeAkademikController.getAll(undefined, 1, 100));

  const prodiOptions = () => [
    { value: '', label: 'Semua Program Studi' },
    ...(prodis()?.data?.map((p) => ({ value: String(p.id), label: `${p.kode} - ${p.nama}` })) || []),
  ];

  const periodeOptions = () => [
    { value: '', label: 'Semua Periode' },
    ...(periodes()?.data?.map((p) => ({
      value: p.id,
      label: `${p.nama}${p.aktif ? ' (Aktif)' : ''}`,
    })) || []),
  ];

  return (
    <div class="flex gap-4 items-center flex-wrap">
      <Show when={props.showProdi !== false}>
        <div class="w-64">
          <Input
            type="select"
            placeholder="Program Studi"
            value={workspace.selectedProdiId() ?? ''}
            onInput={(e) => {
              const val = e.currentTarget.value;
              workspace.setSelectedProdiId(val ? Number(val) : null);
            }}
            isSelect
            selectOptions={prodiOptions()}
          />
        </div>
      </Show>
      <Show when={props.showPeriode !== false}>
        <div class="w-64">
          <Input
            type="select"
            placeholder={props.periodeLabel ?? 'Periode Semester'}
            value={workspace.selectedPeriodeId() ?? ''}
            onInput={(e) => {
              const val = e.currentTarget.value;
              workspace.setSelectedPeriodeId(val || null);
            }}
            isSelect
            selectOptions={periodeOptions()}
          />
        </div>
      </Show>
    </div>
  );
}
