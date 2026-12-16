export interface PrintExamPackageData {
  exam: {
    id: number;
    kodeUjian: string;
    judul: string;
    deskripsi?: string | null;
    durasiMenit: number;
    passingGrade: number;
    contextType: string;
    totalQuestions: number;
    totalPoints: number;
    mataKuliahNama?: string | null;
    ownerNamaSnapshot?: string | null;
  };
  questions: Array<{
    urutan: number;
    questionId: number;
    tipeSoal: string;
    tingkatKesulitan: string;
    pertanyaanMarkdown: string;
    mediaUrl?: string | null;
    bobot: number;
    scoringMode: string;
    topicId?: number | null;
    topicNama?: string | null;
    passage?: {
      id?: number;
      judul?: string | null;
      kontenMarkdown?: string | null;
      audioUrl?: string | null;
    } | null;
    kunciIsianSingkat?: string[] | string | null;
    pedomanPenskoranMarkdown?: string | null;
    options: Array<{
      id: number;
      label: string;
      teksMarkdown: string;
      mediaUrl?: string | null;
      isCorrect: boolean;
      scoreWeight: number;
    }>;
  }>;
}

export interface CbtReviewData {
  participant: {
    id: number;
    nomorPeserta: string;
    namaLengkap: string;
    tipePeserta: string;
    email: string | null;
    instansiAtauProdi: string | null;
  };
  attempt: {
    id: number;
    status: string;
    startedAt: string;
    expiresAt: string;
    submittedAt: string | null;
    objectiveScore: number;
    essayScore: number;
    finalScore: number;
    rawScore: number;
    maxScore: number;
    scaledScore: number;
    isPassed: boolean;
    cheatViolationCount: number;
    ipAddress: string | null;
    deviceFingerprint: string | null;
  };
  exam: {
    id: number;
    judul: string;
    kodeUjian: string;
    durasiMenit: number;
    passingGrade: number;
  };
  schedule: {
    id: number;
    namaSesi: string;
    ruangan: string | null;
  };
  summary: {
    totalQuestions: number;
    correctCount: number;
    incorrectCount: number;
    unansweredCount: number;
    doubtfulCount: number;
  };
  questions: Array<{
    urutan: number;
    questionId: number;
    tipeSoal: string;
    tingkatKesulitan: string;
    pertanyaanMarkdown: string;
    mediaUrl: string | null;
    bobot: number;
    scoringMode: string;
    passage: {
      judul: string;
      kontenMarkdown: string;
      audioUrl?: string | null;
    } | null;
    kunciIsianSingkat: unknown;
    pedomanPenskoranMarkdown: string | null;
    options: Array<{
      id: number;
      label: string;
      teksMarkdown: string;
      mediaUrl: string | null;
      isCorrect: boolean;
      scoreWeight: number;
      isSelected: boolean;
    }>;
    studentAnswer: {
      answerId: number;
      selectedOptionIds: number[] | null;
      answerText: string | null;
      attachmentUrl: string | null;
      attachments?: Array<{
        id: string;
        url: string;
        fileName: string;
        mimeType: string;
        size: number;
        width?: number | null;
        height?: number | null;
        source: string;
        capturedAt: string;
        blurScore?: number | null;
      }>;
      isDoubtful: boolean;
      isCorrect: boolean;
      scoreEarned: number;
      graderUserId: number | null;
      graderFeedback: string | null;
      clientUpdatedAt: string | null;
    } | null;
  }>;
}
