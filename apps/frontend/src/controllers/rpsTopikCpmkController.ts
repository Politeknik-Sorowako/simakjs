import { fetchApi } from '../utils/api';

export interface RpsTopikCpmkMapping {
  id: number;
  rpsTopikId: number;
  cpmkId: number;
  bobot: string | null;
  cpmk?: { id: number; kode: string; deskripsi: string };
}

export const rpsTopikCpmkController = {
  async getByTopik(topikId: number): Promise<RpsTopikCpmkMapping[]> {
    return fetchApi<RpsTopikCpmkMapping[]>(`/rps-topik-cpmk?topikId=${topikId}`);
  },

  async setForTopik(
    topikId: number,
    items: { cpmkId: number; bobot?: number | null }[],
  ): Promise<RpsTopikCpmkMapping[]> {
    return fetchApi<RpsTopikCpmkMapping[]>(`/rps-topik-cpmk/topik/${topikId}`, {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
  },
};
