import { t } from 'elysia';

export const cbtClientInfoSchema = t.Optional(
  t.Object({
    platform: t.Optional(t.String({ maxLength: 120 })),
    language: t.Optional(t.String({ maxLength: 40 })),
    timezone: t.Optional(t.String({ maxLength: 80 })),
    screen: t.Optional(
      t.Object({
        width: t.Optional(t.Number()),
        height: t.Optional(t.Number()),
        dpr: t.Optional(t.Number()),
      }),
    ),
    viewport: t.Optional(
      t.Object({
        width: t.Optional(t.Number()),
        height: t.Optional(t.Number()),
      }),
    ),
    touch: t.Optional(t.Boolean()),
    isTouch: t.Optional(t.Boolean()),
    standalone: t.Optional(t.Boolean()),
    displayMode: t.Optional(t.Union([t.Literal('browser'), t.Literal('standalone')])),
    fullscreenSupported: t.Optional(t.Boolean()),
    fullscreenCapability: t.Optional(
      t.Union([t.Literal('standalone'), t.Literal('entered'), t.Literal('rejected'), t.Literal('absent')]),
    ),
    model: t.Optional(t.String({ maxLength: 120 })),
    // Sinyal aplikasi kiosk CBT (Android/iOS) — untuk pengawasan, bukan penegakan.
    app: t.Optional(t.String({ maxLength: 40 })),
    appVersion: t.Optional(t.String({ maxLength: 40 })),
    kioskMode: t.Optional(t.Boolean()),
    kioskType: t.Optional(
      t.Union([
        t.Literal('aac'),
        t.Literal('guided_access'),
        t.Literal('screen_pinning'),
        t.Literal('device_owner'),
        t.Literal('browser'),
      ]),
    ),
    captureDetected: t.Optional(t.Boolean()),
  }),
);

export const cbtPortalLoginSchema = {
  body: t.Object({
    identifier: t.Optional(t.String()),
    nomorPeserta: t.Optional(t.String()),
    passwordOrPin: t.Optional(t.String()),
    accessPin: t.Optional(t.String()),
    tokenRuang: t.String({ minLength: 4, maxLength: 10, error: 'Token ruang ujian wajib diisi (4-10 karakter)' }),
    simakUserId: t.Optional(t.Number()),
    deviceFingerprint: t.Optional(t.String()),
    // Token Cloudflare Turnstile (wajib hanya bila admin mengaktifkan
    // CBT_LOGIN_TURNSTILE_ENABLED).
    turnstileToken: t.Optional(t.String({ maxLength: 4096 })),
    clientInfo: cbtClientInfoSchema,
  }),
};

export const cbtPortalAnswerItemSchema = t.Object({
  questionId: t.Number({ error: 'Question ID wajib diisi' }),
  selectedOptionIds: t.Optional(t.Array(t.Number())),
  answerText: t.Optional(t.String()),
  attachmentIds: t.Optional(t.Array(t.String({ maxLength: 64 }), { maxItems: 3 })),
  isDoubtful: t.Optional(t.Boolean()),
});

export const cbtPortalAnswerSchema = {
  body: t.Object({
    attemptId: t.Number({ error: 'Attempt ID wajib diisi' }),
    questionId: t.Number({ error: 'Question ID wajib diisi' }),
    selectedOptionIds: t.Optional(t.Array(t.Number())),
    answerText: t.Optional(t.String()),
    attachmentIds: t.Optional(t.Array(t.String({ maxLength: 64 }), { maxItems: 3 })),
    isDoubtful: t.Optional(t.Boolean()),
    sessionToken: t.Optional(t.String()),
    deviceFingerprint: t.Optional(t.String()),
  }),
};

export const cbtPortalBatchAnswerSchema = {
  body: t.Object({
    attemptId: t.Number({ error: 'Attempt ID wajib diisi' }),
    answers: t.Array(cbtPortalAnswerItemSchema, {
      minItems: 1,
      maxItems: 200,
      error: 'Daftar jawaban batch tidak valid',
    }),
    sessionToken: t.Optional(t.String()),
    deviceFingerprint: t.Optional(t.String()),
  }),
};

export const cbtPortalAdvanceSectionSchema = {
  body: t.Object({
    attemptId: t.Number({ error: 'Attempt ID wajib diisi' }),
    currentSectionKey: t.Optional(t.String({ maxLength: 80 })),
    targetSectionKey: t.Optional(t.String({ maxLength: 80 })),
    reason: t.Optional(t.Union([t.Literal('MANUAL'), t.Literal('TIMEOUT')])),
    sessionToken: t.Optional(t.String()),
    deviceFingerprint: t.Optional(t.String()),
  }),
};

const cbtCheatEventTypeSchema = t.Union([
  t.Literal('TAB_SWITCH'),
  t.Literal('WINDOW_BLUR'),
  t.Literal('EXIT_FULLSCREEN'),
  t.Literal('COPY_PASTE'),
  t.Literal('DEVTOOLS'),
  t.Literal('MULTI_DEVICE_ATTEMPT'),
  t.Literal('RETURN_TO_EXAM'),
  // Sinyal aplikasi kiosk: tangkapan layar/recording dan upaya keluar kiosk.
  // Keduanya dicatat sebagai bahan review pengawas dan TIDAK menambah hitungan lock.
  t.Literal('SCREEN_CAPTURE'),
  t.Literal('KIOSK_EXIT_ATTEMPT'),
]);

export const cbtPortalHeartbeatSchema = {
  body: t.Object({
    attemptId: t.Number({ error: 'Attempt ID wajib diisi' }),
    sessionToken: t.Optional(t.String()),
    deviceFingerprint: t.Optional(t.String()),
    clientInfo: cbtClientInfoSchema,
    cheatEvent: t.Optional(
      t.Object({
        eventType: cbtCheatEventTypeSchema,
        keterangan: t.String(),
        metadata: t.Optional(t.Record(t.String(), t.Any())),
      }),
    ),
    pendingCheatEvents: t.Optional(
      t.Array(
        t.Object({
          clientEventId: t.String({ minLength: 4, maxLength: 64 }),
          eventType: cbtCheatEventTypeSchema,
          keterangan: t.String(),
          occurredAt: t.Optional(t.String()),
          wasOffline: t.Optional(t.Boolean()),
          metadata: t.Optional(t.Record(t.String(), t.Any())),
        }),
        { maxItems: 50 },
      ),
    ),
    webcamSnapshot: t.Optional(t.String()),
  }),
};

export const cbtPortalFinishSchema = {
  body: t.Object({
    attemptId: t.Number({ error: 'Attempt ID wajib diisi' }),
    answers: t.Optional(t.Array(cbtPortalAnswerItemSchema, { maxItems: 200 })),
    sessionToken: t.Optional(t.String()),
    deviceFingerprint: t.Optional(t.String()),
  }),
};
