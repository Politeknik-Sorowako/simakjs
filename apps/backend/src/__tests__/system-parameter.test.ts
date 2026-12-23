import { describe, expect, it } from 'bun:test';
import { SystemParameterService } from '../services/system-parameter.service';

describe('SystemParameterService — Toggle Blocking KHS & KRS', () => {
  it('default parameter: KHS diblokir (true), KRS tidak diblokir (false)', () => {
    const defaults = SystemParameterService.defaults();
    expect(defaults.BLOCK_KHS_JIKA_TANGGUNGAN.value).toBe('true');
    expect(defaults.BLOCK_KHS_JIKA_TANGGUNGAN.type).toBe('boolean');
    expect(defaults.BLOCK_KRS_JIKA_TANGGUNGAN.value).toBe('false');
    expect(defaults.BLOCK_KRS_JIKA_TANGGUNGAN.type).toBe('boolean');
  });

  it('nilai tersimpan menang atas default dan helper membaca nilainya', async () => {
    await SystemParameterService.set('BLOCK_KHS_JIKA_TANGGUNGAN', 'false');
    expect(await SystemParameterService.isKhsBlockEnabled()).toBe(false);

    await SystemParameterService.set('BLOCK_KHS_JIKA_TANGGUNGAN', 'true');
    expect(await SystemParameterService.isKhsBlockEnabled()).toBe(true);

    await SystemParameterService.set('BLOCK_KRS_JIKA_TANGGUNGAN', 'true');
    expect(await SystemParameterService.isKrsBlockEnabled()).toBe(true);

    await SystemParameterService.set('BLOCK_KRS_JIKA_TANGGUNGAN', 'false');
    expect(await SystemParameterService.isKrsBlockEnabled()).toBe(false);
  });
});

describe('SystemParameterService — IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', () => {
  it('default bernilai false bertipe boolean dan helper membaca nilainya', async () => {
    const defaults = SystemParameterService.defaults();
    expect(defaults.IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN.value).toBe('false');
    expect(defaults.IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN.type).toBe('boolean');

    await SystemParameterService.set('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'true');
    expect(await SystemParameterService.isKompensasiBayarOverDailyAllowed()).toBe(true);

    await SystemParameterService.set('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'false');
    expect(await SystemParameterService.isKompensasiBayarOverDailyAllowed()).toBe(false);
  });

  it('validateParamValue hanya menerima true/false untuk IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', () => {
    expect(SystemParameterService.validateParamValue('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'true')).toEqual({
      ok: true,
      value: 'true',
    });
    expect(SystemParameterService.validateParamValue('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'false')).toEqual({
      ok: true,
      value: 'false',
    });
    expect(SystemParameterService.validateParamValue('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', '  TRUE ')).toEqual({
      ok: true,
      value: 'true',
    });
    const invalid = SystemParameterService.validateParamValue('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'yes');
    expect(invalid.ok).toBe(false);
  });
});
