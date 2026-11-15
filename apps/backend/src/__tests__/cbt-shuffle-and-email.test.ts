import { describe, expect, it } from 'bun:test';
import { buildGroupedQuestionOrder } from '../utils/cbt-shuffle';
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

describe('CBT Grouped Question Ordering & Intra-Group Shuffle', () => {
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

  it('mengacak soal hanya di dalam grup masing-masing dan tidak pernah melintas antar grup', () => {
    const seenPermutations = new Set<string>();

    for (let run = 0; run < 40; run++) {
      let step = run;
      const seededRng = () => {
        step = (step * 1664525 + 1013904223) % 4294967296;
        return step / 4294967296;
      };
      const ordered = buildGroupedQuestionOrder(sampleItems, true, seededRng);
      seenPermutations.add(ordered.join(','));

      expect(ordered).toHaveLength(8);

      // Slot 0..2 wajib berisi hanya soal passage 10
      expect(new Set(ordered.slice(0, 3))).toEqual(new Set([101, 102, 103]));

      // Slot 3 wajib soal mandiri 201 (urutan antar-grup tetap)
      expect(ordered[3]).toBe(201);

      // Slot 4..6 wajib berisi hanya soal passage 20
      expect(new Set(ordered.slice(4, 7))).toEqual(new Set([301, 302, 303]));

      // Slot 7 wajib soal mandiri 401
      expect(ordered[7]).toBe(401);
    }

    // Pastikan pengacakan benar-benar menghasilkan lebih dari 1 permutasi dalam grup
    expect(seenPermutations.size).toBeGreaterThan(1);
  });

  it('menangani daftar kosong atau seluruh soal tanpa grup dengan aman', () => {
    expect(buildGroupedQuestionOrder([], true)).toEqual([]);
    const standalone = [
      { questionId: 1, passageId: null },
      { questionId: 2, passageId: null },
    ];
    expect(buildGroupedQuestionOrder(standalone, true)).toEqual([1, 2]);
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
