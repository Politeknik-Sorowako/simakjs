/**
 * Aturan rilis nilai per mahasiswa (KRS).
 *
 * - Kelas dikunci (`kelas_kuliah.is_locked = true`) → nilai seluruh mahasiswa resmi dirilis.
 * - `krs.is_withheld = true` → rilis nilai mahasiswa tersebut ditahan: nilai disembunyikan
 *   dari mahasiswa (KHS/Transkrip) dan dikecualikan dari IPS/IPK, walau kelas sudah terkunci.
 * - Nilai KRS yang ditahan tetap dapat diedit dosen/admin walau kelas terkunci, sedangkan
 *   definisi komponen & bobot tetap terkunci.
 */
export function isNilaiReleased(kelasIsLocked: boolean, isWithheld?: boolean | null): boolean {
  return Boolean(kelasIsLocked) && !isWithheld;
}

export function isNilaiEditable(kelasIsLocked: boolean, isWithheld?: boolean | null): boolean {
  return !kelasIsLocked || Boolean(isWithheld);
}

/**
 * Memeriksa apakah seluruh KRS dalam daftar boleh diedit pada kelas yang terkunci.
 * Mengembalikan `true` bila kelas terbuka atau semua KRS berstatus ditahan.
 */
export function canEditNilaiKrsList(
  kelasIsLocked: boolean,
  krsStatusList: Array<{ isWithheld?: boolean | null }>,
): boolean {
  if (!kelasIsLocked) return true;
  if (krsStatusList.length === 0) return false;
  return krsStatusList.every((row) => Boolean(row.isWithheld));
}
