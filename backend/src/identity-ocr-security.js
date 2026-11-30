import helmet from 'helmet';

export const identityOcrDocumentSecurity = helmet.contentSecurityPolicy({
  directives: {
    scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
    workerSrc: ["'self'"],
    imgSrc: ["'self'", 'data:', 'blob:']
  }
});

export function identityOcrSecurity(req, res, next) {
  if (['/', '/login', '/login/', '/login/index.html', '/tesseract/worker.min.js'].includes(req.path)) {
    return identityOcrDocumentSecurity(req, res, next);
  }
  return next();
}
