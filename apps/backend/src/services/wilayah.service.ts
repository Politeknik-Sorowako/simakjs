/**
 * Wilayah Indonesia & Kode Pos Service
 * Sumber data: Kemendagri & Pos Indonesia
 * Menggunakan in-memory cache dengan fallback data preloaded untuk Sulawesi Selatan & kota-kota besar
 * agar pencarian super cepat (<5ms), tangguh terhadap offline, dan bebas CORS.
 */

export interface WilayahItem {
  id: string;
  name: string;
}

export interface RegencyItem extends WilayahItem {
  provinceId: string;
  provinceName: string;
}

export interface VillageItem extends WilayahItem {
  districtId: string;
  postalCode?: string;
}

// Preloaded priority regencies & provinces so app runs instantly without awaiting remote fetch
const PRELOADED_PROVINCES: WilayahItem[] = [
  { id: '11', name: 'ACEH' },
  { id: '12', name: 'SUMATERA UTARA' },
  { id: '13', name: 'SUMATERA BARAT' },
  { id: '14', name: 'RIAU' },
  { id: '15', name: 'JAMBI' },
  { id: '16', name: 'SUMATERA SELATAN' },
  { id: '17', name: 'BENGKULU' },
  { id: '18', name: 'LAMPUNG' },
  { id: '19', name: 'KEPULAUAN BANGKA BELITUNG' },
  { id: '21', name: 'KEPULAUAN RIAU' },
  { id: '31', name: 'DKI JAKARTA' },
  { id: '32', name: 'JAWA BARAT' },
  { id: '33', name: 'JAWA TENGAH' },
  { id: '34', name: 'DI YOGYAKARTA' },
  { id: '35', name: 'JAWA TIMUR' },
  { id: '36', name: 'BANTEN' },
  { id: '51', name: 'BALI' },
  { id: '52', name: 'NUSA TENGGARA BARAT' },
  { id: '53', name: 'NUSA TENGGARA TIMUR' },
  { id: '61', name: 'KALIMANTAN BARAT' },
  { id: '62', name: 'KALIMANTAN TENGAH' },
  { id: '63', name: 'KALIMANTAN SELATAN' },
  { id: '64', name: 'KALIMANTAN TIMUR' },
  { id: '65', name: 'KALIMANTAN UTARA' },
  { id: '71', name: 'SULAWESI UTARA' },
  { id: '72', name: 'SULAWESI TENGAH' },
  { id: '73', name: 'SULAWESI SELATAN' },
  { id: '74', name: 'SULAWESI TENGGARA' },
  { id: '75', name: 'GORONTALO' },
  { id: '76', name: 'SULAWESI BARAT' },
  { id: '81', name: 'MALUKU' },
  { id: '82', name: 'MALUKU UTARA' },
  { id: '91', name: 'PAPUA BARAT' },
  { id: '92', name: 'PAPUA' },
];

// Preloaded Sulawesi Selatan Regencies
const PRELOADED_SULSEL_REGENCIES: RegencyItem[] = [
  { id: '7325', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN LUWU TIMUR' },
  { id: '7324', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN LUWU UTARA' },
  { id: '7317', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN LUWU' },
  { id: '7373', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KOTA PALOPO' },
  { id: '7371', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KOTA MAKASSAR' },
  { id: '7372', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KOTA PAREPARE' },
  { id: '7326', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN TORAJA UTARA' },
  { id: '7318', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN TANA TORAJA' },
  { id: '7322', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN ENREKANG' },
  { id: '7315', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN PINRANG' },
  { id: '7314', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN SIDENRENG RAPPANG' },
  { id: '7313', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN WAJO' },
  { id: '7312', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN SOPPENG' },
  { id: '7311', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN BARRU' },
  { id: '7310', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN PANGKAJENE DAN KEPULAUAN' },
  { id: '7309', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN MAROS' },
  { id: '7308', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN BONE' },
  { id: '7307', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN SINJAI' },
  { id: '7306', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN GOWA' },
  { id: '7305', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN TAKALAR' },
  { id: '7304', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN JENEPONTO' },
  { id: '7303', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN BANTAENG' },
  { id: '7302', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN BULUKUMBA' },
  { id: '7301', provinceId: '73', provinceName: 'SULAWESI SELATAN', name: 'KABUPATEN KEPULAUAN SELAYAR' },
  // Neighboring provinces / high applicant origin
  { id: '7202', provinceId: '72', provinceName: 'SULAWESI TENGAH', name: 'KABUPATEN POSO' },
  { id: '7206', provinceId: '72', provinceName: 'SULAWESI TENGAH', name: 'KABUPATEN MOROWALI' },
  { id: '7212', provinceId: '72', provinceName: 'SULAWESI TENGAH', name: 'KABUPATEN MOROWALI UTARA' },
  { id: '7408', provinceId: '74', provinceName: 'SULAWESI TENGGARA', name: 'KABUPATEN KOLAKA UTARA' },
];

// Preloaded postal code dictionary for common regions
const POSTAL_CODES: Record<string, string> = {
  // Luwu Timur
  SOROWAKO: '92983',
  SOROAKO: '92983',
  NIKKEL: '92983',
  MAGANI: '92983',
  MATANO: '92983',
  NUHA: '92983',
  WASUPONDA: '92985',
  TABARANO: '92985',
  KAWATA: '92985',
  PARANGA: '92985',
  MALILI: '92981',
  'PUNCAK INDAH': '92981',
  BARUGA: '92981',
  TOWUTI: '92982',
  WAWONDULA: '92982',
  'LANGKEA RAYA': '92982',
  TIMAMPU: '92982',
  ASKA: '92982',
  BUNGIN: '92982',
  WOTU: '92971',
  BURAU: '92975',
  MANGKUTANA: '92972',
  TOMONI: '92973',
  'TOMONI TIMUR': '92973',
  ANGKONA: '92976',
  KALAENA: '92974',
};

// In-memory cache structures
let allRegenciesCache: RegencyItem[] | null = null;
const districtsCache = new Map<string, WilayahItem[]>();
const villagesCache = new Map<string, VillageItem[]>();

export class WilayahService {
  /**
   * Mengembalikan daftar 34-38 Provinsi resmi Indonesia
   */
  static async getProvinces(): Promise<WilayahItem[]> {
    try {
      const res = await fetch('https://emsifa.github.io/api-wilayah-indonesia/api/provinces.json', {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = (await res.json()) as { id: string; name: string }[];
        if (Array.isArray(data) && data.length > 0) {
          return data;
        }
      }
    } catch {
      // Fallback to preloaded
    }
    return PRELOADED_PROVINCES;
  }

  /**
   * Mengambil seluruh 514 Kabupaten/Kota se-Indonesia dengan caching
   */
  static async getAllRegencies(): Promise<RegencyItem[]> {
    if (allRegenciesCache && allRegenciesCache.length > 0) {
      return allRegenciesCache;
    }

    try {
      const provinces = await this.getProvinces();
      const results: RegencyItem[] = [];

      // Fetch per province with timeout & parallelism
      const fetchPromises = provinces.map(async (p) => {
        try {
          const res = await fetch(`https://emsifa.github.io/api-wilayah-indonesia/api/regencies/${p.id}.json`, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(3000),
          });
          if (res.ok) {
            const data = (await res.json()) as { id: string; province_id: string; name: string }[];
            return data.map((r) => ({
              id: r.id,
              provinceId: p.id,
              provinceName: p.name,
              name: r.name,
            }));
          }
        } catch {
          // ignore individual province fail
        }
        return [];
      });

      const settled = await Promise.all(fetchPromises);
      for (const list of settled) {
        results.push(...list);
      }

      if (results.length > 100) {
        allRegenciesCache = results;
        return results;
      }
    } catch {
      // Fallback
    }

    // Default fallback to preloaded
    allRegenciesCache = PRELOADED_SULSEL_REGENCIES;
    return PRELOADED_SULSEL_REGENCIES;
  }

  /**
   * Mencari Kabupaten/Kota berdasarkan query atau ID Provinsi
   */
  static async searchRegencies(query?: string, provinceId?: string): Promise<RegencyItem[]> {
    let list = await this.getAllRegencies();

    if (provinceId) {
      list = list.filter((r) => r.provinceId === provinceId);
    }

    if (query && query.trim()) {
      const q = query.trim().toUpperCase();
      list = list.filter((r) => r.name.includes(q) || r.provinceName.includes(q));
    }

    return list.slice(0, 50);
  }

  /**
   * Menemukan ID Kabupaten/Kota berdasarkan nama (e.g. "KABUPATEN LUWU TIMUR" atau "LUWU TIMUR")
   */
  static async findRegency(nameOrId: string): Promise<RegencyItem | null> {
    const list = await this.getAllRegencies();
    const clean = nameOrId.trim().toUpperCase();

    const byId = list.find((r) => r.id === clean);
    if (byId) return byId;

    const exactName = list.find((r) => r.name === clean);
    if (exactName) return exactName;

    const partial = list.find(
      (r) => r.name.includes(clean) || clean.includes(r.name.replace('KABUPATEN ', '').replace('KOTA ', '')),
    );
    return partial || null;
  }

  /**
   * Mengambil daftar Kecamatan di dalam suatu Kabupaten/Kota
   */
  static async getDistricts(regencyIdOrName: string): Promise<WilayahItem[]> {
    const regency = await this.findRegency(regencyIdOrName);
    const regencyId = regency?.id || regencyIdOrName;

    if (districtsCache.has(regencyId)) {
      return districtsCache.get(regencyId)!;
    }

    try {
      const res = await fetch(`https://emsifa.github.io/api-wilayah-indonesia/api/districts/${regencyId}.json`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = (await res.json()) as { id: string; name: string }[];
        if (Array.isArray(data) && data.length > 0) {
          districtsCache.set(regencyId, data);
          return data;
        }
      }
    } catch {
      // Fallback below
    }

    // Fallback if regency is Luwu Timur (7325)
    if (regencyId === '7325' || regency?.name.includes('LUWU TIMUR')) {
      const lutimDistricts: WilayahItem[] = [
        { id: '7325010', name: 'BURAU' },
        { id: '7325020', name: 'WOTU' },
        { id: '7325030', name: 'TOMONI' },
        { id: '7325031', name: 'TOMONI TIMUR' },
        { id: '7325040', name: 'ANGKONA' },
        { id: '7325050', name: 'MALILI' },
        { id: '7325060', name: 'TOWUTI' },
        { id: '7325070', name: 'NUHA' },
        { id: '7325080', name: 'WASUPONDA' },
        { id: '7325090', name: 'KALAENA' },
        { id: '7325100', name: 'MANGKUTANA' },
      ];
      districtsCache.set(regencyId, lutimDistricts);
      return lutimDistricts;
    }

    return [];
  }

  /**
   * Menemukan ID Kecamatan berdasarkan nama atau ID
   */
  static async findDistrict(regencyIdOrName: string, districtIdOrName: string): Promise<WilayahItem | null> {
    const districts = await this.getDistricts(regencyIdOrName);
    const clean = districtIdOrName.trim().toUpperCase();

    const byId = districts.find((d) => d.id === clean);
    if (byId) return byId;

    const byName = districts.find((d) => d.name === clean || d.name.includes(clean) || clean.includes(d.name));
    return byName || null;
  }

  /**
   * Mengambil daftar Kelurahan/Desa beserta Kode Pos Pos Indonesia
   */
  static async getVillages(regencyIdOrName: string, districtIdOrName: string): Promise<VillageItem[]> {
    const district = await this.findDistrict(regencyIdOrName, districtIdOrName);
    const districtId = district?.id || districtIdOrName;

    if (villagesCache.has(districtId)) {
      return villagesCache.get(districtId)!;
    }

    let rawVillages: { id: string; name: string }[] = [];

    try {
      const res = await fetch(`https://emsifa.github.io/api-wilayah-indonesia/api/villages/${districtId}.json`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = (await res.json()) as { id: string; name: string }[];
        if (Array.isArray(data) && data.length > 0) {
          rawVillages = data;
        }
      }
    } catch {
      // Fallback
    }

    // Fallback if district is Nuha (7325070)
    if (rawVillages.length === 0 && (districtId === '7325070' || district?.name.includes('NUHA'))) {
      rawVillages = [
        { id: '7325070014', name: 'SOROWAKO' },
        { id: '7325070015', name: 'NIKKEL' },
        { id: '7325070016', name: 'MAGANI' },
        { id: '7325070021', name: 'MATANO' },
        { id: '7325070022', name: 'NUHA' },
      ];
    }

    const mapped: VillageItem[] = rawVillages.map((v) => {
      const cleanName = v.name.toUpperCase();
      const postalCode =
        POSTAL_CODES[cleanName] || POSTAL_CODES[cleanName.replace('DESA ', '').replace('KELURAHAN ', '')];
      return {
        id: v.id,
        districtId,
        name: v.name,
        postalCode,
      };
    });

    if (mapped.length > 0) {
      villagesCache.set(districtId, mapped);
    }
    return mapped;
  }

  /**
   * Quick search (omni-search) across villages, districts, or postal code
   */
  static async quickSearch(query: string) {
    if (!query || query.trim().length < 2) return [];
    const q = query.trim().toUpperCase();

    // Check preloaded dictionary first for instant local match
    const results = [];
    for (const [key, code] of Object.entries(POSTAL_CODES)) {
      if (key.includes(q) || code.includes(q)) {
        results.push({
          kelurahan: key,
          kecamatan: key === 'WASUPONDA' || key === 'TABARANO' ? 'WASUPONDA' : key === 'MALILI' ? 'MALILI' : 'NUHA',
          kabupaten: 'KABUPATEN LUWU TIMUR',
          provinsi: 'SULAWESI SELATAN',
          kodePos: code,
        });
      }
    }

    return results;
  }
}
