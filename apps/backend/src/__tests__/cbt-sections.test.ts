import { describe, expect, it } from 'bun:test';
import {
  buildSectionedQuestionOrder,
  computeSectionWindow,
  normalizeSectionDuration,
  resolveSectionKey,
} from '../utils/cbt-sections';

describe('CBT Section Timer Utilities', () => {
  it('menentukan kunci section dengan prioritas wacana lalu topik lalu mandiri', () => {
    expect(resolveSectionKey({ passageId: 5, topicId: 9 })).toEqual({ key: 'passage:5', groupType: 'PASSAGE' });
    expect(resolveSectionKey({ passageId: null, topicId: 9 })).toEqual({ key: 'topic:9', groupType: 'TOPIC' });
    expect(resolveSectionKey({ passageId: null, topicId: null })).toEqual({
      key: 'standalone',
      groupType: 'STANDALONE',
    });
  });

  it('mengonsolidasikan soal mandiri dan mengikuti urutan konfigurasi', () => {
    const items = [
      { questionId: 1, passageId: null, topicId: 10 },
      { questionId: 2, passageId: null, topicId: null },
      { questionId: 3, passageId: null, topicId: 11 },
      { questionId: 4, passageId: null, topicId: 10 },
      { questionId: 5, passageId: null, topicId: null },
    ];
    const result = buildSectionedQuestionOrder(
      items,
      [
        { sectionKey: 'topic:11', urutan: 1 },
        { sectionKey: 'topic:10', urutan: 2 },
      ],
      false,
      null,
    );

    expect(result.questionOrder).toEqual([3, 1, 4, 2, 5]);
    expect(result.groups.map((group) => group.sectionKey)).toEqual(['topic:11', 'topic:10', 'standalone']);
    expect(result.groups[2].questionIds).toEqual([2, 5]);
  });

  it('menempatkan kelompok yang belum terkonfigurasi di akhir', () => {
    const items = [
      { questionId: 1, passageId: 7, topicId: null },
      { questionId: 2, passageId: 7, topicId: null },
      { questionId: 3, passageId: null, topicId: 3 },
    ];
    const result = buildSectionedQuestionOrder(items, [{ sectionKey: 'topic:3', urutan: 1 }], false, null);

    expect(result.groups.map((group) => group.sectionKey)).toEqual(['topic:3', 'passage:7']);
    expect(result.questionOrder).toEqual([3, 1, 2]);
  });

  it('tidak membawa sisa waktu kelompok ke kelompok berikutnya', () => {
    const attemptExpiresAt = new Date('2026-12-07T10:00:00.000Z');
    const sectionAStart = new Date('2026-12-07T08:30:00.000Z');
    const sectionA = computeSectionWindow(sectionAStart, 30, attemptExpiresAt);
    expect(sectionA.expiresAt.toISOString()).toBe('2026-12-07T09:00:00.000Z');

    const sectionBStart = new Date(sectionA.expiresAt);
    const sectionB = computeSectionWindow(sectionBStart, 20, attemptExpiresAt);
    expect(sectionB.expiresAt.toISOString()).toBe('2026-12-07T09:20:00.000Z');
  });

  it('membatasi durasi section pada batas total ujian', () => {
    const attemptExpiresAt = new Date('2026-12-07T09:10:00.000Z');
    const window = computeSectionWindow(new Date('2026-12-07T08:00:00.000Z'), 90, attemptExpiresAt);
    expect(window.expiresAt.toISOString()).toBe(attemptExpiresAt.toISOString());
  });

  it('menormalkan durasi 0/negatif/tidak valid menjadi tanpa batas', () => {
    expect(normalizeSectionDuration(0)).toBeNull();
    expect(normalizeSectionDuration(-5)).toBeNull();
    expect(normalizeSectionDuration('abc')).toBeNull();
    expect(normalizeSectionDuration(30)).toBe(30);
    expect(normalizeSectionDuration(9999)).toBe(600);
  });
});
