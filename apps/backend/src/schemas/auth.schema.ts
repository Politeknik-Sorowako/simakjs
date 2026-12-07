import { t } from 'elysia';

export const registerSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Registrasi Pengguna Baru',
    description:
      'Mendaftarkan akun baru ke sistem dengan role dosen, mahasiswa, atau guest. Admin, prodi, dan keuangan tidak dapat registrasi mandiri.',
  },
  body: t.Object({
    email: t.String({ format: 'email', description: 'Alamat email pengguna' }),
    password: t.String({
      minLength: 8,
      description: 'Kata sandi (min. 8 karakter, harus ada huruf kapital dan angka)',
    }),
    nama: t.String({ minLength: 3, default: 'Nama Pengguna' }),
    role: t.Optional(
      t.Union([t.Literal('dosen'), t.Literal('mahasiswa'), t.Literal('guest')], { default: 'mahasiswa' }),
    ),
    turnstileToken: t.Optional(t.String({ description: 'Token Cloudflare Turnstile (wajib bila key dikonfigurasi)' })),
  }),
  response: {
    201: t.Object({
      message: t.String({ default: 'Registrasi berhasil' }),
      user: t.Object({
        id: t.Integer({ default: 1 }),
        email: t.String({ default: 'user@example.com' }),
        nama: t.String({ default: 'Nama Pengguna' }),
        role: t.String({ default: 'mahasiswa' }),
      }),
    }),
    400: t.Object({
      error: t.String({ default: 'Email sudah terdaftar' }),
    }),
    403: t.Object({
      error: t.String({ default: 'Registrasi dengan role tersebut tidak diizinkan.' }),
    }),
  },
};

export const validateResetTokenSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Validasi Token Reset Password',
    description:
      'Memvalidasi token reset password dan mengambil email pengguna. Token hanya valid 1 jam dan single-use.',
  },
  body: t.Object({
    token: t.String({ description: 'Token dari email reset password' }),
  }),
  response: {
    200: t.Object({
      email: t.String({ default: 'user@example.com' }),
    }),
    400: t.Object({
      error: t.String({ default: 'Token reset password tidak valid atau kedaluwarsa' }),
    }),
  },
};

export const resetPasswordSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Reset Password dengan Token atau Kode OTP',
    description: 'Mengatur ulang password menggunakan token reset atau kode 2FA OTP 6-digit email.',
  },
  body: t.Object({
    token: t.Optional(t.String({ description: 'Token dari email reset password' })),
    email: t.Optional(
      t.String({
        minLength: 1,
        maxLength: 255,
        description: 'Alamat email atau username (@politekniksorowako.ac.id)',
      }),
    ),
    otp: t.Optional(t.String({ minLength: 6, maxLength: 6, description: 'Kode OTP 6-digit dari email' })),
    password: t.String({
      minLength: 8,
      description: 'Password baru (min. 8 karakter, harus ada huruf kapital dan angka)',
    }),
  }),
  response: {
    200: t.Object({
      message: t.String({ default: 'Password Anda berhasil diubah. Silakan login kembali.' }),
    }),
    400: t.Object({
      error: t.String({ default: 'Token reset password tidak valid atau kedaluwarsa' }),
    }),
    422: t.Object({
      success: t.Boolean(),
      error: t.String(),
      message: t.String(),
    }),
  },
};

export const forgotPasswordSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Lupa Password',
    description: 'Meminta link reset password via email. Token valid 1 jam dan single-use.',
  },
  body: t.Object({
    email: t.String({
      minLength: 1,
      maxLength: 255,
      description: 'Alamat email atau username (@politekniksorowako.ac.id)',
    }),
    turnstileToken: t.Optional(t.String({ description: 'Token Cloudflare Turnstile (wajib bila key dikonfigurasi)' })),
  }),
  response: {
    200: t.Object({
      message: t.String({ default: 'Jika email terdaftar, link reset password telah dikirim.' }),
    }),
    429: t.Object({
      error: t.String({ default: 'Terlalu banyak permintaan. Silakan coba lagi dalam 15 menit.' }),
      retryAfter: t.Number({ default: 900 }),
    }),
  },
};

export const loginSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Login Pengguna',
    description: 'Login menggunakan email/username dan password untuk mendapatkan token JWT.',
  },
  body: t.Object({
    email: t.String({
      minLength: 1,
      maxLength: 255,
      description: 'Alamat email atau username (@politekniksorowako.ac.id)',
    }),
    password: t.String({ description: 'Kata sandi' }),
    turnstileToken: t.Optional(t.String({ description: 'Token Cloudflare Turnstile (wajib bila fitur login aktif)' })),
  }),
  response: {
    200: t.Union([
      t.Object({
        message: t.String({ default: 'Login berhasil' }),
        token: t.String({ default: 'eyJhbGciOiJIUzI1NiIsInR...' }),
        user: t.Object({
          id: t.Integer({ default: 1 }),
          email: t.String({ default: 'user@example.com' }),
          nama: t.String({ default: 'Nama Pengguna' }),
          role: t.String({ default: 'mahasiswa' }),
          mustChangePassword: t.Optional(t.Boolean({ default: false })),
          theme: t.Optional(t.String()),
          avatar: t.Optional(t.String()),
          twoFactorEnabled: t.Optional(t.Boolean()),
        }),
      }),
      t.Object({
        requires2FA: t.Literal(true),
        twoFactorToken: t.String(),
        message: t.String({ default: 'Verifikasi 2FA diperlukan.' }),
      }),
    ]),
    401: t.Object({
      error: t.String({ default: 'Email atau password salah' }),
    }),
    403: t.Object({
      error: t.String({ default: 'Akun Anda belum diaktifkan' }),
    }),
    429: t.Object({
      error: t.String({ default: 'Terlalu banyak percobaan login. Silakan coba lagi.' }),
      retryAfter: t.Number({ default: 900 }),
    }),
  },
};

export const clearRateLimitSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Bersihkan Rate Limit Login',
    description:
      'Menghapus rate limit percobaan login/forgot-password untuk sebuah email sekaligus rate limit global per-IP (opsional IP target). Hanya dapat diakses oleh Admin/Super Admin.',
  },
  body: t.Object({
    email: t.String({
      minLength: 1,
      maxLength: 255,
      description: 'Alamat email atau username yang rate limit-nya akan dibersihkan',
    }),
    ip: t.Optional(
      t.String({
        minLength: 1,
        maxLength: 45,
        description: 'IP yang bucket global-nya dibersihkan (default: IP pemanggil)',
      }),
    ),
  }),
  response: {
    200: t.Object({
      message: t.String({ default: 'Rate limit berhasil dibersihkan.' }),
      loginCleared: t.Boolean(),
      forgotCleared: t.Boolean(),
      globalCleared: t.Boolean(),
      ip: t.String(),
    }),
    400: t.Object({
      error: t.String({ default: 'Email wajib diisi' }),
    }),
    403: t.Object({
      error: t.String({ default: 'Akses ditolak. Hanya Admin.' }),
    }),
    404: t.Object({
      error: t.String({ default: 'Tidak ada rate limit aktif untuk email/IP tersebut.' }),
    }),
  },
};

export const googleAuthUrlSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Dapatkan URL OAuth Google',
    description: 'Menghasilkan URL autentikasi Google Workspace OAuth2 dengan opsi parameter state.',
  },
  query: t.Object({
    state: t.Optional(t.String({ description: 'OAuth state parameter (misal tujuan redirect atau cbt)' })),
  }),
};

export const googleCallbackSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Callback Google Workspace SSO',
    description: 'Menukar authorization code Google untuk autentikasi user domain @politekniksorowako.ac.id.',
  },
  body: t.Object({
    code: t.String({ description: 'Authorization code dari Google OAuth' }),
  }),
};

export const activateAccountSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Aktivasi Akun Pengguna',
    description:
      'Memverifikasi token aktivasi dari email atau kode 2FA OTP 6-digit untuk mengaktifkan akun pengguna serta opsional menetapkan kata sandi baru.',
  },
  body: t.Object({
    token: t.Optional(t.String({ description: 'Token aktivasi dari link email' })),
    email: t.Optional(
      t.String({
        minLength: 1,
        maxLength: 255,
        description: 'Alamat email atau username (@politekniksorowako.ac.id)',
      }),
    ),
    otp: t.Optional(t.String({ minLength: 6, maxLength: 6, description: 'Kode OTP 6-digit dari email' })),
    password: t.Optional(
      t.String({
        minLength: 8,
        description: 'Kata sandi baru (min. 8 karakter, harus ada huruf kapital dan angka)',
      }),
    ),
  }),
};

export const resendActivationSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Kirim Ulang Email Aktivasi',
    description: 'Mengirim ulang tautan aktivasi akun ke alamat email pengguna.',
  },
  body: t.Object({
    email: t.String({
      minLength: 1,
      maxLength: 255,
      description: 'Alamat email atau username (@politekniksorowako.ac.id)',
    }),
    turnstileToken: t.Optional(t.String({ description: 'Token Cloudflare Turnstile (wajib bila key dikonfigurasi)' })),
  }),
};

export const twoFactorEnableSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Aktifkan 2FA',
    description: 'Memverifikasi kode 6-digit TOTP awal dan menyimpan rahasia 2FA user.',
  },
  body: t.Object({
    secret: t.String({ description: 'Secret key base32' }),
    code: t.String({ minLength: 6, maxLength: 6, description: 'Kode 6-digit dari aplikasi authenticator' }),
  }),
};

export const twoFactorDisableSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Nonaktifkan 2FA',
    description: 'Menonaktifkan 2FA dengan konfirmasi password dan kode 6-digit TOTP.',
  },
  body: t.Object({
    password: t.String({ description: 'Kata sandi saat ini' }),
    code: t.String({ minLength: 6, maxLength: 6, description: 'Kode 6-digit dari aplikasi authenticator' }),
  }),
};

export const activateAccountWithOtpSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Aktivasi Akun Pengguna dengan OTP 6-Digit',
    description: 'Memverifikasi kode OTP 6-digit yang dikirim ke email untuk mengaktifkan akun.',
  },
  body: t.Object({
    email: t.String({
      minLength: 1,
      maxLength: 255,
      description: 'Alamat email atau username (@politekniksorowako.ac.id)',
    }),
    otp: t.String({ minLength: 6, maxLength: 6, description: 'Kode OTP 6-digit dari email' }),
  }),
};

export const resendActivationOtpSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Kirim Ulang Kode OTP Aktivasi',
    description: 'Mengirim ulang kode OTP 6-digit aktivasi ke email pengguna.',
  },
  body: t.Object({
    email: t.String({
      minLength: 1,
      maxLength: 255,
      description: 'Alamat email atau username (@politekniksorowako.ac.id)',
    }),
    turnstileToken: t.Optional(t.String({ description: 'Token Cloudflare Turnstile' })),
  }),
};

export const requestPasswordResetOtpSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Minta Kode OTP Reset Password',
    description: 'Mengirimkan kode OTP 6-digit reset password ke email pengguna.',
  },
  body: t.Object({
    email: t.String({
      minLength: 1,
      maxLength: 255,
      description: 'Alamat email atau username (@politekniksorowako.ac.id)',
    }),
    turnstileToken: t.Optional(t.String({ description: 'Token Cloudflare Turnstile' })),
  }),
};

export const resetPasswordWithOtpSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Reset Password dengan Kode OTP 6-Digit',
    description: 'Mengatur ulang password menggunakan email, kode OTP 6-digit, dan password baru.',
  },
  body: t.Object({
    email: t.String({
      minLength: 1,
      maxLength: 255,
      description: 'Alamat email atau username (@politekniksorowako.ac.id)',
    }),
    otp: t.String({ minLength: 6, maxLength: 6, description: 'Kode OTP 6-digit dari email' }),
    password: t.String({
      minLength: 8,
      description: 'Password baru (min. 8 karakter, harus ada huruf kapital dan angka)',
    }),
  }),
};

export const twoFactorVerifyLoginSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Verifikasi Kode 2FA Saat Login',
    description: 'Memverifikasi kode TOTP 6-digit atau backup recovery code untuk menyelesaikan login 2FA.',
  },
  body: t.Object({
    twoFactorToken: t.String({ description: 'Token sementara 2FA dari step 1 login' }),
    code: t.String({ description: 'Kode 6-digit TOTP atau kode recovery backup' }),
    isRecovery: t.Optional(t.Boolean({ default: false, description: 'True jika menggunakan kode recovery' })),
  }),
};

export const impersonateSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Masuk Sebagai Pengguna Lain (Super Admin Only)',
    description: 'Mengganti sesi aktif Super Admin menjadi pengguna lain tanpa password untuk troubleshooting.',
  },
  body: t.Object({
    userId: t.Integer({ description: 'ID pengguna yang akan disamarkan' }),
  }),
};

export const stopImpersonateSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Kembali ke Akun Super Admin',
    description: 'Mengakhiri sesi penyamaran dan memulihkan sesi Super Admin asli.',
  },
};

export const verifyInvitationSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Verifikasi Token Undangan',
    description: 'Memvalidasi token undangan aktivasi akun pengguna.',
  },
  query: t.Object({
    token: t.String({ description: 'Token dari tautan undangan email' }),
  }),
};

export const acceptInvitationSchema = {
  detail: {
    tags: ['Autentikasi'],
    summary: 'Terima Undangan & Tetapkan Password',
    description: 'Mengaktifkan akun dan menyimpan password baru.',
  },
  body: t.Object({
    token: t.String({ description: 'Token dari tautan undangan email' }),
    password: t.String({ minLength: 8, description: 'Password baru minimal 8 karakter' }),
  }),
};
