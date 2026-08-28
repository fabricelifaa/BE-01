/**
 * Express 5 already forwards a rejected promise from a handler to the error
 * middleware. This wrapper is kept for two reasons: it makes the intent
 * explicit at every route, and it keeps the handlers portable if the app is
 * ever mounted under an Express 4 router (e.g. inside a legacy gateway).
 *
 * @param {Function} fn async (req, res, next) => any
 */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export default asyncHandler;
