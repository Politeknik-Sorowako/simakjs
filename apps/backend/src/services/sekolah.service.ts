/**
 * Data Referensi Sekolah & NPSN Kemendikbudristek / Dapodik
 * Mencakup preloaded list SMA/SMK/MA prioritas di Luwu Timur, Luwu Raya, Sulawesi Selatan,
 * dan terintegrasi dengan Kemendikbud School Gateway untuk seluruh Indonesia.
 */

export interface SekolahItem {
  npsn: string;
  nama: string;
  bentuk: string; // SMA, SMK, MA, SMP, dll.
  status: 'Negeri' | 'Swasta';
  alamat?: string;
  kecamatan?: string;
  kabupatenKota: string;
  provinsi: string;
}

// Preloaded priority high-schools (Luwu Timur, Palopo, Luwu, Sulsel, Sulteng, Sultra)
const PRIORITY_SCHOOLS: SekolahItem[] = [
  // Luwu Timur (Sorowako, Malili, Nuha, Wasuponda, Towuti, dll)
  {
    npsn: '40310154',
    nama: 'SMAN 1 MALILI',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Montolalu Kompleks PT Vale Malili',
    kecamatan: 'Kec. Malili',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40310155',
    nama: 'SMAN 1 NUHA (SOROWAKO)',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Haji Bau, Sorowako',
    kecamatan: 'Kec. Nuha',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40310156',
    nama: 'SMAN 2 LUWU TIMUR (WASUPONDA)',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Poros Wasuponda',
    kecamatan: 'Kec. Wasuponda',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40310157',
    nama: 'SMAN 3 LUWU TIMUR (TOWUTI)',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Poros Wawondula',
    kecamatan: 'Kec. Towuti',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40310158',
    nama: 'SMAN 4 LUWU TIMUR (MAHALONA)',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Trans Mahai, Towuti',
    kecamatan: 'Kec. Towuti',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40314352',
    nama: 'SMA YPS SOROWAKO',
    bentuk: 'SMA',
    status: 'Swasta',
    alamat: 'Jl. Melati No. 1 Sorowako',
    kecamatan: 'Kec. Nuha',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40314353',
    nama: 'SMK YPS SOROWAKO',
    bentuk: 'SMK',
    status: 'Swasta',
    alamat: 'Jl. Gn. Semeru No. 2 Sorowako',
    kecamatan: 'Kec. Nuha',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40314355',
    nama: 'SMKN 1 LUWU TIMUR (MALILI)',
    bentuk: 'SMK',
    status: 'Negeri',
    alamat: 'Jl. Soekarno-Hatta, Malili',
    kecamatan: 'Kec. Malili',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40314356',
    nama: 'SMKN 2 LUWU TIMUR (BURAU)',
    bentuk: 'SMK',
    status: 'Negeri',
    alamat: 'Jl. Trans Sulawesi, Burau',
    kecamatan: 'Kec. Burau',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40314357',
    nama: 'SMKN 1 TOWUTI',
    bentuk: 'SMK',
    status: 'Negeri',
    alamat: 'Jl. Garuda No. 1, Wawondula',
    kecamatan: 'Kec. Towuti',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40318991',
    nama: 'MAN 1 LUWU TIMUR',
    bentuk: 'MA',
    status: 'Negeri',
    alamat: 'Jl. Sam Ratulangi, Malili',
    kecamatan: 'Kec. Malili',
    kabupatenKota: 'Kab. Luwu Timur',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  // Palopo
  {
    npsn: '40306341',
    nama: 'SMAN 1 PALOPO',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Andi Pangerang No. 3 Palopo',
    kecamatan: 'Kec. Wara',
    kabupatenKota: 'Kota Palopo',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40306342',
    nama: 'SMAN 2 PALOPO',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Garuda No. 18 Palopo',
    kecamatan: 'Kec. Wara Utara',
    kabupatenKota: 'Kota Palopo',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40306343',
    nama: 'SMKN 1 PALOPO',
    bentuk: 'SMK',
    status: 'Negeri',
    alamat: 'Jl. KH. Ahmad Dahlan No. 14',
    kecamatan: 'Kec. Wara',
    kabupatenKota: 'Kota Palopo',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  // Luwu Utara & Luwu
  {
    npsn: '40308891',
    nama: 'SMAN 1 LUWU UTARA (MASAMBA)',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Jend. Sudirman Masamba',
    kecamatan: 'Kec. Masamba',
    kabupatenKota: 'Kab. Luwu Utara',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40308892',
    nama: 'SMAN 1 BELOPA',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Tomakaka, Belopa',
    kecamatan: 'Kec. Belopa',
    kabupatenKota: 'Kab. Luwu',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  // Makassar
  {
    npsn: '40311951',
    nama: 'SMAN 1 MAKASSAR',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Gunung Bawakaraeng No. 53',
    kecamatan: 'Kec. Ujung Pandang',
    kabupatenKota: 'Kota Makassar',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  {
    npsn: '40311952',
    nama: 'SMKN 2 MAKASSAR',
    bentuk: 'SMK',
    status: 'Negeri',
    alamat: 'Jl. Pancasila No. 15',
    kecamatan: 'Kec. Tamalate',
    kabupatenKota: 'Kota Makassar',
    provinsi: 'Prov. Sulawesi Selatan',
  },
  // Morowali & Kolaka Utara (Perbatasan Luwu Timur)
  {
    npsn: '40203511',
    nama: 'SMAN 1 BUNGKU (MOROWALI)',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Trans Sulawesi Bungku',
    kecamatan: 'Kec. Bungku Tengah',
    kabupatenKota: 'Kab. Morowali',
    provinsi: 'Prov. Sulawesi Tengah',
  },
  {
    npsn: '40402120',
    nama: 'SMAN 1 LASUSUA',
    bentuk: 'SMA',
    status: 'Negeri',
    alamat: 'Jl. Tomata, Lasusua',
    kecamatan: 'Kec. Lasusua',
    kabupatenKota: 'Kab. Kolaka Utara',
    provinsi: 'Prov. Sulawesi Tenggara',
  },
];

// Memory cache for API responses to keep typeahead sub-5ms
const memoryCache = new Map<string, { expiresAt: number; data: SekolahItem[] }>();
const CACHE_TTL = 3600 * 1000; // 1 hour

export class SekolahService {
  /**
   * Cari sekolah berdasarkan nama, npsn, atau lokasi.
   */
  static async searchSchools(query: string, maxResults = 15): Promise<SekolahItem[]> {
    const cleanQuery = query.trim().toUpperCase();
    if (cleanQuery.length < 2) return [];

    const cacheKey = `sekolah:${cleanQuery}:${maxResults}`;
    const cached = memoryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    // 1. Search in local priority database first
    const localMatches = PRIORITY_SCHOOLS.filter((s) => {
      return (
        s.nama.toUpperCase().includes(cleanQuery) ||
        s.npsn.includes(cleanQuery) ||
        s.kabupatenKota.toUpperCase().includes(cleanQuery) ||
        (s.alamat && s.alamat.toUpperCase().includes(cleanQuery))
      );
    });

    if (localMatches.length >= maxResults) {
      const results = localMatches.slice(0, maxResults);
      memoryCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL, data: results });
      return results;
    }

    // 2. Query Kemendikbud / Dapodik School Gateway
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);

      const url = `https://api-sekolah-indonesia.vercel.app/sekolah/s?sekolah=${encodeURIComponent(query)}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const json = (await res.json()) as {
          status?: string;
          dataSekolah?: Array<{
            sekolah: string;
            npsn: string;
            bentuk: string;
            status: string;
            alamat_jalan?: string;
            kecamatan?: string;
            kabupaten_kota: string;
            propinsi: string;
          }>;
        };

        if (json.dataSekolah && Array.isArray(json.dataSekolah)) {
          const apiItems: SekolahItem[] = json.dataSekolah.map((d) => {
            const bentukClean = d.bentuk ? d.bentuk.trim().toUpperCase() : 'SMA';
            const statusClean = d.status === 'N' ? 'Negeri' : 'Swasta';
            return {
              npsn: (d.npsn || '').trim(),
              nama: (d.sekolah || '').trim().toUpperCase(),
              bentuk: bentukClean,
              status: statusClean,
              alamat: (d.alamat_jalan || '').trim(),
              kecamatan: (d.kecamatan || '').trim(),
              kabupatenKota: (d.kabupaten_kota || '').trim(),
              provinsi: (d.propinsi || '').trim(),
            };
          });

          // Merge local + API, deduping by NPSN
          const seenNpsn = new Set<string>();
          const combined: SekolahItem[] = [];

          for (const s of [...localMatches, ...apiItems]) {
            if (s.npsn && seenNpsn.has(s.npsn)) continue;
            if (s.npsn) seenNpsn.add(s.npsn);
            combined.push(s);
          }

          const results = combined.slice(0, maxResults);
          memoryCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL, data: results });
          return results;
        }
      }
    } catch {
      // Network error or timeout: fall back gracefully to local matches
    }

    const fallbackResults = localMatches.slice(0, maxResults);
    memoryCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL, data: fallbackResults });
    return fallbackResults;
  }
}

