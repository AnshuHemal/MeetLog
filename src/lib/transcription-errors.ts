/** Trying again does not help. The message is for the person who uploads. */
export class PermanentError extends Error {}

/** Gemini answered with an error. Status 0 means that the answer itself could not be used. */
export class GeminiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "GeminiRequestError";
  }
}
