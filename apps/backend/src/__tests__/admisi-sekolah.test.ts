import { describe, expect, it } from 'bun:test';
import { app } from '../app';
import { SekolahService } from '../services/sekolah.service';

describe('Admisi Sekolah & NPSN Suggestion API', () => {
  it('harus mengembalikan sekolah prioritas lokal Sorowako / Luwu Timur dengan cepat', async () => {
    const results = await SekolahService.searchSchools('Sorowako');
    expect(results.length).toBeGreaterThan(0);

    const yps = results.find((s) => s.nama.includes('SMA YPS'));
    expect(yps).toBeDefined();
    expect(yps?.npsn).toBe('40314352');
    expect(yps?.kabupatenKota).toBe('Kab. Luwu Timur');
    expect(yps?.bentuk).toBe('SMA');
  });

  it('harus mengembalikan sekolah berdasarkan pencarian kata Malili', async () => {
    const results = await SekolahService.searchSchools('Malili');
    expect(results.length).toBeGreaterThan(0);

    const sman1 = results.find((s) => s.nama.includes('SMAN 1 MALILI'));
    expect(sman1).toBeDefined();
    expect(sman1?.npsn).toBe('40310154');
    expect(sman1?.bentuk).toBe('SMA');
  });

  it('harus memanggil endpoint GET /admisi/sekolah/search melalui HTTP routing', async () => {
    const res = await app.handle(
      new Request('http://localhost/admisi/sekolah/search?q=Towuti', {
        headers: { host: 'localhost' },
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Array<{ nama: string; npsn: string; bentuk: string }> };
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data.some((s) => s.nama.includes('TOWUTI'))).toBe(true);
  });
});

