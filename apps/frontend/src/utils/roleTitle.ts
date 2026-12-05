/**
 * Label jabatan/role yang tampil pada lembar pengesahan dokumen tindak lanjut
 * (SP/TTE). Dipakai bersama oleh halaman daftar & halaman cetak agar konsisten.
 */
export const formatRoleTitle = (role?: string | null): string => {
  switch (role?.toLowerCase()) {
    case 'kaprodi':
      return 'Ketua Program Studi';
    case 'wadir1':
      return 'Wakil Direktur 1 (Akademik)';
    case 'wadir3':
      return 'Wakil Direktur 3 (Kemahasiswaan)';
    case 'direktur':
      return 'Direktur';
    case 'kemahasiswaan':
      return 'Bagian Kemahasiswaan';
    default:
      return role ? role.toUpperCase() : '-';
  }
};
