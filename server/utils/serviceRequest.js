'use strict';

function isOptionalCallbackNumber(value) {
  return value === '' ||
    (/^\+?[0-9 ()-]+$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g, '')));
}

// Keep the optional callback in the existing stored description so the dashboard
// can recover it even if notification delivery fails, without a schema migration.
function prepareServiceRequest(req) {
  req.body.email = req.user.email;
  if (req.body.phone) req.body.brief = 'Callback phone: ' + req.body.phone + '\n\n' + req.body.brief;
}

module.exports = { isOptionalCallbackNumber, prepareServiceRequest };
