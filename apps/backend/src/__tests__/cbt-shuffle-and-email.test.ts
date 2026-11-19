import { describe, expect, it } from 'bun:test';
import {
  buildGroupedQuestionOrder,
  createSeededRng,
  isPinnedOption,
  shuffleOptionsForAttempt,
} from '../utils/cbt-shuffle';
import { DEFAULT_EMAIL_DOMAIN, isValidNormalizedEmail, normalizeEmailInput } from '../utils/email-normalize';

describe('Email Normalization Utils', () => {
  it('melengkapi username tanpa @ dengan domain default dan menormalisasi huruf kecil', () => {
    expect(DEFAULT_EMAIL_DOMAIN).toBe('politekniksorowako.ac.id');
    expect(normalizeEmailInput('  Budi.Santoso  ')).toBe(`budi.santoso@${DEFAULT_EMAIL_DOMAIN}`);
    expect(normalizeEmailInput('DOSEN1@gmail.com ')).toBe('dosen1@gmail.com');
    expect(normalizeEmailInput('   ')).toBe('');
    expect(normalizeEmailInput(null)).toBe('');
  });

  it('mendukung override default domain untuk fleksibilitas domain masa depan', () => {
    expect(normalizeEmailInput('andi', 'student.politekniksorowako.ac.id')).toBe(
      'andi@student.politekniksorowako.ac.id',
    );
    expect(normalizeEmailInput('andi', '@alumni.poliwako.ac.id')).toBe('andi@alumni.poliwako.ac.id');
  });

  it('memvalidasi email hasil normalisasi dengan benar', () => {
    expect(isValidNormalizedEmail(normalizeEmailInput('budi'))).toBe(true);
    expect(isValidNormalizedEmail(normalizeEmailInput('user@example.org'))).toBe(true);
    expect(isValidNormalizedEmail(normalizeEmailInput('budi santoso'))).toBe(false);
    expect(isValidNormalizedEmail(normalizeEmailInput('budi@'))).toBe(false);
    expect(isValidNormalizedEmail('')).toBe(false);
  });
});

describe('CBT Grouped Question Ordering & Intra-Group Shuffle (Opsi A)', () => {
  const sampleItems = [
    { questionId: 101, passageId: 10, urutan: 1 },
    { questionId: 102, passageId: 10, urutan: 2 },
    { questionId: 201, passageId: null, urutan: 3 },
    { questionId: 301, passageId: 20, urutan: 4 },
    { questionId: 302, passageId: 20, urutan: 5 },
    { questionId: 103, passageId: 10, urutan: 6 }, // non-contiguous passage 10
    { questionId: 303, passageId: 20, urutan: 7 },
    { questionId: 401, passageId: null, urutan: 8 },
  ];

  it('mengonsolidasikan soal dengan passageId sama pada kemunculan pertama saat shuffle=false', () => {
    const ordered = buildGroupedQuestionOrder(sampleItems, false);
    expect(ordered).toEqual([101, 102, 103, 201, 301, 302, 303, 401]);
  });

  it('mengacak soal dalam grup dan mengacak seluruh soal mandiri (Opsi A) tanpa menabrak batas grup', () => {
    const seenPermutations = new Set<string>();
    const seenStandalonePermutations = new Set<string>();

    for (let run = 0; run < 40; run++) {
      const seededRng = createSeededRng(`run_${run}`);
      const ordered = buildGroupedQuestionOrder(sampleItems, true, seededRng);
      seenPermutations.add(ordered.join(','));

      expect(ordered).toHaveLength(8);

      // Slot 0..2 wajib berisi hanya soal passage 10
      expect(new Set(ordered.slice(0, 3))).toEqual(new Set([101, 102, 103]));

      // Slot 3 dan Slot 7 adalah slot soal mandiri (urutan blok grup tetap, soal mandiri teracak)
      expect(new Set([ordered[3], ordered[7]])).toEqual(new Set([201, 401]));
      seenStandalonePermutations.add(`${ordered[3]}-${ordered[7]}`);

      // Slot 4..6 wajib berisi hanya soal passage 20
      expect(new Set(ordered.slice(4, 7))).toEqual(new Set([301, 302, 303]));
    }

    // Pastikan pengacakan menghasilkan permutasi dalam grup dan permutasi soal mandiri
    expect(seenPermutations.size).toBeGreaterThan(1);
    expect(seenStandalonePermutations.size).toBeGreaterThan(1);
  });

  it('mengacak 100% butir soal ketika seluruh soal adalah soal mandiri (tanpa grup wacana/topik)', () => {
    expect(buildGroupedQuestionOrder([], true)).toEqual([]);
    const standalone = [
      { questionId: 1, passageId: null },
      { questionId: 2, passageId: null },
      { questionId: 3, passageId: null },
      { questionId: 4, passageId: null },
    ];

    const seenOrders = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const rng = createSeededRng(`seed_${i}`);
      const ordered = buildGroupedQuestionOrder(standalone, true, rng);
      expect(ordered).toHaveLength(4);
      expect(new Set(ordered)).toEqual(new Set([1, 2, 3, 4]));
      seenOrders.add(ordered.join(','));
    }

    expect(seenOrders.size).toBeGreaterThan(1);
  });

  it('mengonsolidasikan dan mengacak soal per kelompok/topik (topicId) saat passageId kosong', () => {
    const topicItems = [
      { questionId: 11, passageId: null, topicId: 1, urutan: 1 },
      { questionId: 12, passageId: null, topicId: 1, urutan: 2 },
      { questionId: 21, passageId: null, topicId: 2, urutan: 3 },
      { questionId: 13, passageId: null, topicId: 1, urutan: 4 },
      { questionId: 31, passageId: null, topicId: null, urutan: 5 },
      { questionId: 22, passageId: null, topicId: 2, urutan: 6 },
    ];

    expect(buildGroupedQuestionOrder(topicItems, false)).toEqual([11, 12, 13, 21, 22, 31]);

    const seenPermutations = new Set<string>();
    for (let run = 0; run < 30; run++) {
      let step = run + 1;
      const seededRng = () => {
        step = (step * 1664525 + 1013904223) % 4294967296;
        return step / 4294967296;
      };
      const ordered = buildGroupedQuestionOrder(topicItems, true, seededRng);
      seenPermutations.add(ordered.join(','));

      expect(ordered).toHaveLength(6);
      expect(new Set(ordered.slice(0, 3))).toEqual(new Set([11, 12, 13]));
      expect(new Set(ordered.slice(3, 5))).toEqual(new Set([21, 22]));
      expect(ordered[5]).toBe(31);
    }

    expect(seenPermutations.size).toBeGreaterThan(1);
  });
});

describe('CBT Option Shuffling with Pinned Choices', () => {
  it('mendeteksi opsi yang wajib ditahan di urutan bawah dengan tepat', () => {
    // Pola positif
    expect(isPinnedOption('Semua benar')).toBe(true);
    expect(isPinnedOption('Semua benar.')).toBe(true);
    expect(isPinnedOption('**Semua benar.**')).toBe(true);
    expect(isPinnedOption('*Semua benar*')).toBe(true);
    expect(isPinnedOption('D. Semua benar.')).toBe(true);
    expect(isPinnedOption('(e) Semua jawaban benar')).toBe(true);
    expect(isPinnedOption('Semua pilihan benar')).toBe(true);
    expect(isPinnedOption('Semua opsi benar')).toBe(true);
    expect(isPinnedOption('Semua jawaban di atas benar')).toBe(true);
    expect(isPinnedOption('Semua pilihan di atas benar')).toBe(true);
    expect(isPinnedOption('Semua di atas benar')).toBe(true);
    expect(isPinnedOption('Semua salah')).toBe(true);
    expect(isPinnedOption('Semua jawaban salah')).toBe(true);
    expect(isPinnedOption('Semua pilihan salah')).toBe(true);
    expect(isPinnedOption('Tidak ada yang benar')).toBe(true);
    expect(isPinnedOption('Tidak ada jawaban yang benar')).toBe(true);
    expect(isPinnedOption('Tidak ada pilihan yang benar')).toBe(true);
    expect(isPinnedOption('Bukan salah satu di atas')).toBe(true);
    expect(isPinnedOption('All of the above')).toBe(true);
    expect(isPinnedOption('None of the above')).toBe(true);

    // Pola negatif (opsi biasa)
    expect(isPinnedOption('Pengertian alignment adalah...')).toBe(false);
    expect(isPinnedOption('Kopling.')).toBe(false);
    expect(isPinnedOption('Roda gigi dan puli')).toBe(false);
    expect(isPinnedOption('Semua komponen mesin dilumasi secara berkala')).toBe(false);
    expect(isPinnedOption('')).toBe(false);
    expect(isPinnedOption(null)).toBe(false);
  });

  it('menahan opsi "Semua benar" di posisi paling bawah saat pilihan jawaban diacak', () => {
    const options = [
      { id: 1, teksMarkdown: 'Puli dan sabuk penggerak' },
      { id: 2, teksMarkdown: 'Roda gigi rantai' },
      { id: 3, teksMarkdown: 'Kopling' },
      { id: 4, teksMarkdown: 'Semua benar.' },
    ];

    for (let i = 0; i < 20; i++) {
      const shuffled = shuffleOptionsForAttempt(options, 100, 200, 300 + i);
      expect(shuffled).toHaveLength(4);

      // Opsi terakhir WAJIB "Semua benar." (id: 4)
      expect(shuffled[3].id).toBe(4);
      expect(shuffled[3].teksMarkdown).toBe('Semua benar.');

      // 3 opsi pertama berisi kumpulan opsi 1, 2, 3
      const firstThreeIds = new Set(shuffled.slice(0, 3).map((o) => o.id));
      expect(firstThreeIds).toEqual(new Set([1, 2, 3]));
    }
  });

  it('menghasilkan urutan deterministik per attempt dan question sehingga stabil saat reload/resume', () => {
    const options = [
      { id: 11, teksMarkdown: 'Opsi Satu' },
      { id: 12, teksMarkdown: 'Opsi Dua' },
      { id: 13, teksMarkdown: 'Opsi Tiga' },
      { id: 14, teksMarkdown: 'Opsi Empat' },
    ];

    const firstRun = shuffleOptionsForAttempt(options, 999, 888, 777);
    const firstIds = firstRun.map((o) => o.id);

    // 10x panggil ulang dengan attempt, participant, question yang sama
    for (let r = 0; r < 10; r++) {
      const reRun = shuffleOptionsForAttempt(options, 999, 888, 777);
      expect(reRun.map((o) => o.id)).toEqual(firstIds);
    }

    // Attempt id berbeda menghasilkan pengacakan yang berbeda
    const differentAttemptRun = shuffleOptionsForAttempt(options, 1000, 888, 777);
    const differentAttemptIds = differentAttemptRun.map((o) => o.id);
    expect(differentAttemptIds).toHaveLength(4);
    expect(new Set(differentAttemptIds)).toEqual(new Set([11, 12, 13, 14]));
  });
});
