/** Intentional HTTP error that the central Express handler can map to a status. */
export class HttpError extends Error {
  readonly status: number;
  readonly expose: boolean;

  constructor(status: number, message: string, expose = status < 500) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.expose = expose;
  }
}
