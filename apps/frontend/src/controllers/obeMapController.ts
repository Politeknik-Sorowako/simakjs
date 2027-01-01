import { fetchApi } from '../utils/api';

export interface ObeMapBobotRef {
  bobot: number;
  normalized: number;
}

export interface ObeMapData {
  prodi: { id: number; kode: string; nama: string; jenjang: string };
  periode: { id: string; nama: string } | null;
  kurikulum: {
    id: number;
    kode: string;
    nama: string;
    semesterMulai: string;
    isAktif: boolean;
    isLocked: boolean;
  } | null;
  profilLulusan: { id: number; kode: string; deskripsi: string; urutan: number }[];
  cpl: {
    id: number;
    kode: string;
    deskripsi: string;
    aspek: string;
    sumber: string;
    cplBakuId: number | null;
    urutan: number;
    bobotKePl: ({ plId: number } & ObeMapBobotRef)[];
  }[];
  cpmk: {
    id: number;
    kode: string;
    deskripsi: string;
    mataKuliahId: number;
    mkKode: string | null;
    mkNama: string | null;
    bobotMk: number | null;
    bobotKeCpl: ({ cplId: number } & ObeMapBobotRef)[];
  }[];
  rps: {
    id: number;
    mataKuliahId: number;
    mkKode: string | null;
    mkNama: string | null;
    periodeId: string;
    topik: {
      id: number;
      pertemuanKe: number;
      topik: string;
      subTopik: string | null;
      bobotKeCpmk: ({ cpmkId: number } & ObeMapBobotRef)[];
    }[];
  }[];
}

export const obeMapController = {
  async getMap(prodiId: number, periodeId?: string): Promise<ObeMapData> {
    const params = new URLSearchParams({ prodiId: String(prodiId) });
    if (periodeId) params.append('periodeId', periodeId);
    return fetchApi<ObeMapData>(`/laporan-obe/obe-map?${params.toString()}`);
  },
};
