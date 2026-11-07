import { describe, expect, it } from 'bun:test';
import {
  calculateStringSimilarity,
  evaluateShortAnswer,
  levenshteinDistance,
  normalizeAnswerText,
} from '../utils/cbt-scoring';

describe('CBT Scoring Utility - Short Answer Similarity & Whitespace Normalization', () => {
  it('normalizes answer text by lowercasing and stripping all whitespace', () => {
    expect(normalizeAnswerText('  Pembangkit Listrik Tenaga Air  ')).toBe('pembangkitlistriktenagaair');
    expect(normalizeAnswerText('PLTA\n\t')).toBe('plta');
    expect(normalizeAnswerText('')).toBe('');
    expect(normalizeAnswerText(null)).toBe('');
  });

  it('calculates levenshtein distance correctly', () => {
    expect(levenshteinDistance('kitten', 'sitting')).toBe(3);
    expect(levenshteinDistance('sorowako', 'sorowako')).toBe(0);
    expect(levenshteinDistance('', 'test')).toBe(4);
  });

  it('calculates string similarity ignoring case and whitespace', () => {
    expect(calculateStringSimilarity('Pancasila', 'pancasila')).toBe(1.0);
    expect(calculateStringSimilarity('panca  sila', 'Pancasila')).toBe(1.0);
    expect(calculateStringSimilarity('Jakarta', 'Jakartaa')).toBeCloseTo(0.875, 2);
  });

  it('evaluates short answer with multiple key alternatives and gives full points for close match', () => {
    const keys = ['Pancasila', 'dasar negara', 'lima sila'];
    const maxScore = 5.0;

    // Exact match (case & whitespace insensitive)
    const exact = evaluateShortAnswer('  panca sila ', keys, maxScore);
    expect(exact.isCorrect).toBe(true);
    expect(exact.scoreEarned).toBe(5.0);
    expect(exact.similarity).toBe(1.0);
    expect(exact.bestMatchedKey).toBe('Pancasila');

    // Minor typo / close match (similarity >= 95% gets 100% score)
    const typo = evaluateShortAnswer('pancasile', keys, maxScore);
    expect(typo.similarity).toBeGreaterThan(0.85);
    expect(typo.isCorrect).toBe(true);
    expect(typo.bestMatchedKey).toBe('Pancasila');

    // Completely wrong answer gets 0 points
    const wrong = evaluateShortAnswer('komunis', keys, maxScore);
    expect(wrong.isCorrect).toBe(false);
    expect(wrong.scoreEarned).toBe(0);
  });

  it('handles empty student answers gracefully', () => {
    const res = evaluateShortAnswer('', ['jawaban'], 10);
    expect(res.scoreEarned).toBe(0);
    expect(res.isCorrect).toBe(false);
    expect(res.similarity).toBe(0);
  });
});

