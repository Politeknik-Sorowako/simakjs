/** Error domain: resource yang diminta tidak ditemukan (dipetakan ke HTTP 404). */
export class NotFoundError extends Error {
  constructor(message = 'Data tidak ditemukan.') {
    super(message);
    this.name = 'NotFoundError';
  }
}
