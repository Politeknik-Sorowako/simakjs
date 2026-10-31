import { describe, expect, it } from 'bun:test';
import { app } from '../app';
import { getAuthToken } from './test-helper';

describe('Admisi Wilayah & Kode Pos API', () => {
  it('harus mengembalikan daftar provinsi resmi Indonesia', async () => {
    const token = await getAuthToken('wilayah_test@example.com', 'calon_mahasiswa');
    const res = await app.handle(
      new Request('http://localhost/admisi/wilayah/provinsi', {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThanOrEqual(30);

    const sulsel = body.data.find((p: { name: string }) => p.name.includes('SULAWESI SELATAN'));
    expect(sulsel).toBeDefined();
    expect(sulsel.id).toBe('73');
  });

  it('harus mencari kabupaten/kota berdasarkan nama atau id provinsi', async () => {
    const token = await getAuthToken('wilayah_test@example.com', 'calon_mahasiswa');
    const res = await app.handle(
      new Request('http://localhost/admisi/wilayah/kabupaten?q=Luwu', {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThanOrEqual(1);

    const lutim = body.data.find((r: { name: string }) => r.name.includes('LUWU TIMUR'));
    expect(lutim).toBeDefined();
    expect(lutim.provinceName).toBe('SULAWESI SELATAN');
  });

  it('harus mengembalikan daftar kecamatan di dalam Kabupaten Luwu Timur', async () => {
    const token = await getAuthToken('wilayah_test@example.com', 'calon_mahasiswa');
    const res = await app.handle(
      new Request('http://localhost/admisi/wilayah/kecamatan?kabupaten=KABUPATEN+LUWU+TIMUR', {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.data)).toBe(true);

    const nuha = body.data.find((d: { name: string }) => d.name.includes('NUHA'));
    expect(nuha).toBeDefined();
  });

  it('harus mengembalikan daftar kelurahan/desa beserta kode pos di dalam Kecamatan Nuha', async () => {
    const token = await getAuthToken('wilayah_test@example.com', 'calon_mahasiswa');
    const res = await app.handle(
      new Request('http://localhost/admisi/wilayah/kelurahan?kabupaten=KABUPATEN+LUWU+TIMUR&kecamatan=NUHA', {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.data)).toBe(true);

    const sorowako = body.data.find((v: { name: string }) => v.name.includes('SORO'));
    expect(sorowako).toBeDefined();
    expect(sorowako.postalCode).toBe('92983');
  });
});

