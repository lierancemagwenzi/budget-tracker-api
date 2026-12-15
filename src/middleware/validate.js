import { HttpError } from '../utils/httpError.js';

// Validates req[source] against a zod schema and stores the parsed result on req.valid[source].
export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(new HttpError(400, 'Validation failed', { details }));
  }
  req.valid = { ...req.valid, [source]: result.data };
  next();
};
